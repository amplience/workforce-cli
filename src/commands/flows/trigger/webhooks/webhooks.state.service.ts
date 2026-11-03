import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {createWriteStream, type WriteStream} from 'node:fs'
import {appendFile, copyFile, mkdir, readdir, readFile, rename, stat, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import path from 'node:path'

import type {PayloadItem, PayloadSource} from '../../../../lib/payload-source.js'

import {slugify} from '../../../../lib/backup/backup-dir.js'
import {openPayloadSource, parsePayload, readLines} from '../../../../lib/payload-source.js'

const STATE_DIR = 'state'
const MANIFEST_FILE = 'manifest.json'
const STATE_READ_BATCH = 100

export type ItemStatus = 'completed' | 'failed' | 'in-progress'

export type Location = 'pending' | ItemStatus

export type ItemError = {message: string; status?: number}

export type ItemEvent = {at: string} & (
  | {from: Location; to: ItemStatus; type: 'moved'}
  | {runId: string; status: string; type: 'run-status'}
  | {type: 'sent'}
)

export type ItemState = {
  beganAt: string
  correlationId?: string
  error?: ItemError
  /** What happened to the item, oldest first. */
  events: ItemEvent[]
  ref: string
  runId?: string
  runStatus?: string
  /** Set once the hub has accepted the webhook; an in-progress item without it may or may not have been delivered. */
  sentAt?: string
  /** The session that first handled the item. It never changes, so the item stays with that session when it settles later. */
  session: number
  status: ItemStatus
  updatedAt: string
}

export type InProgressItem = ItemState & {correlationId: string}

export type StatePatch = Partial<Pick<ItemState, 'runId' | 'runStatus' | 'sentAt'>>

export type RunCounts = {completed: number; failed: number; inProgress: number; pending: number}

export type SessionCounts = {completed: number; failed: number; inProgress: number}

export type SessionSettings = {
  /** The `--collect-output` names, when output was collected. */
  collectOutput?: {names: string[]}
  matchTimeoutMinutes: number
  maxConcurrency: number
}

/** What a session did that cannot be worked out from the item states. */
export type SessionTotals = {elapsedMs: number; pausedMs: number; rateLimited: number; retried: number; sent: number}

export type SessionRecord = {
  after?: RunCounts
  before: RunCounts
  /** Absent when the session was interrupted before it finished. */
  endedAt?: string
  session: number
  settings: SessionSettings
  startedAt: string
  /** The items this session started, and how they ended up. */
  triggered?: SessionCounts & SessionTotals
}

export type RunKind = 'folder' | 'jsonl'

export type RunOptions = {
  /** Absolute path of the user's input. */
  inputPath: string
  profile: string
  stateDir: string
  webhook: string
}

export type CreateRunOptions = RunOptions & {cliVersion: string; webhookId: string}

export type Manifest = {
  cliVersion: string
  completedAt?: string
  createdAt: string
  history: SessionRecord[]
  inputPath: string
  kind: RunKind
  profile: string
  /** How many sessions have worked on the run, counting only those that had something to do. */
  sessions: number
  status: 'complete' | 'incomplete'
  total: number
  updatedAt: string
  webhook: {id: string; name: string}
}

export type RunStore = {
  /** Moves a pending item to in-progress, recording the correlation id its webhook is sent with. */
  begin: (ref: string, correlationId: string) => Promise<void>
  complete: (ref: string, patch?: StatePatch) => Promise<void>
  counts: () => RunCounts
  dir: string
  /** Moves a pending or in-progress item to failed. */
  fail: (ref: string, error: ItemError, patch?: StatePatch) => Promise<void>
  /** Records how the session went and, when nothing is left to do, that the run is complete. */
  finishSession: (totals: SessionTotals) => Promise<void>
  getState: (ref: string) => ItemState | undefined
  inProgress: () => InProgressItem[]
  kind: RunKind
  manifest: () => Manifest
  /** Reads the payloads of in-progress items from the run's own record of them. */
  readPayloads: (refs: string[]) => Promise<Map<string, PayloadItem>>
  /** Items started by the current session, and items started by earlier ones, by how they stand now. */
  sessionCounts: () => {earlier: SessionCounts; thisRun: SessionCounts}
  /** Where each change to the run's files is described, once it has been made (or, for a dry run, would be). */
  setLogger: (log: (message: string) => void) => void
  /** The items of the original input that have no state yet. */
  source: PayloadSource
  /** Starts a session, or returns undefined (recording nothing) when there is nothing pending or in progress. */
  startSession: (settings: SessionSettings) => Promise<number | undefined>
  update: (ref: string, patch: StatePatch) => Promise<void>
}

/**
 * Where the items of a run are recorded. Pending items are never copied or moved: they are read from the user's
 * original input. The folder layout copies a file into `in-progress/` when it starts and then moves it between
 * the state directories, the JSONL layout appends its line to a `.jsonl` file per bucket. Item states are written
 * before items are moved, so a crash between the two is put right by `repair`.
 */
type Layout = {
  init: () => Promise<void>
  move: (ref: string, from: Location, to: ItemStatus) => Promise<void>
  readPayloads: (refs: string[]) => Promise<Map<string, PayloadItem>>
  /** With `readOnly`, only rebuilds what is held in memory and leaves every file on disk as it is. */
  repair: (states: Map<string, ItemState>, readOnly?: boolean) => Promise<void>
  source: (skip: (ref: string) => boolean) => AsyncGenerator<PayloadItem>
}

export function defaultStateDir(): string {
  return path.join(homedir(), '.amplience', 'workforce')
}

export function runDirFor({inputPath, profile, stateDir, webhook}: RunOptions): string {
  const hash = createHash('sha256').update(inputPath).digest('hex').slice(0, 8)
  return path.join(stateDir, 'trigger', slugify(profile), `${slugify(webhook)}-${hash}`)
}

export async function writeFileAtomic(file: string, content: string): Promise<void> {
  const temporary = `${file}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, file)
}

const BUCKETS: ItemStatus[] = ['completed', 'failed', 'in-progress']

function folderLayout(runDir: string, inputPath: string): Layout {
  const dirOf = (status: ItemStatus): string => path.join(runDir, status)

  return {
    async init() {
      await Promise.all(BUCKETS.map((status) => mkdir(dirOf(status), {recursive: true})))
    },

    move: (ref, from, to) =>
      from === 'pending'
        ? copyFile(path.join(inputPath, ref), path.join(dirOf(to), ref))
        : rename(path.join(dirOf(from), ref), path.join(dirOf(to), ref)),

    async readPayloads(refs) {
      const items = new Map<string, PayloadItem>()
      for (const ref of refs) {
        // A dry run never runs `repair`, so a file that never reached its folder (a crash between writing the state
        // and copying the file) must be read from the original rather than reported as unreadable.
        // eslint-disable-next-line no-await-in-loop
        const text = await readFile(path.join(dirOf('in-progress'), ref), 'utf8')
          .catch(() => readFile(path.join(inputPath, ref), 'utf8'))
          .catch(() => {})
        items.set(ref, {ref, ...(text === undefined ? {error: 'Could not read file'} : parsePayload(text))})
      }

      return items
    },

    async repair(states, readOnly) {
      if (readOnly) {
        return
      }

      const found = new Set<string>()

      for (const location of BUCKETS) {
        // eslint-disable-next-line no-await-in-loop
        const names = await readdir(dirOf(location)).catch(() => [] as string[])
        for (const name of names) {
          const expected = states.get(name)?.status
          if (expected !== undefined && expected !== location) {
            // eslint-disable-next-line no-await-in-loop
            await rename(path.join(dirOf(location), name), path.join(dirOf(expected), name))
          }

          found.add(name)
        }
      }

      // The state was written but the file never reached its folder.
      for (const {ref, status} of states.values()) {
        if (!found.has(ref)) {
          // eslint-disable-next-line no-await-in-loop
          await copyFile(path.join(inputPath, ref), path.join(dirOf(status), ref)).catch(() => {})
        }
      }
    },

    async *source(skip) {
      const source = await openPayloadSource(inputPath)
      for await (const item of source.items()) {
        if (!skip(item.ref)) {
          yield item
        }
      }
    },
  }
}

async function writeLine(stream: WriteStream, text: string): Promise<void> {
  if (!stream.write(text)) {
    await once(stream, 'drain')
  }
}

function closeStream(stream: WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once('error', reject)
    stream.end(resolve)
  })
}

function jsonlLayout(runDir: string, inputPath: string): Layout {
  const bucketFiles: Record<ItemStatus, string> = {
    completed: path.join(runDir, 'completed.jsonl'),
    failed: path.join(runDir, 'failed.jsonl'),
    'in-progress': path.join(runDir, 'in-progress.jsonl'),
  }
  // Raw text of lines that are not completed or failed yet, so moving a line never rescans the input.
  const lines = new Map<string, string>()
  const inProgress = new Set<string>()

  const rawOf = (ref: string): string => {
    const text = lines.get(ref)
    if (text === undefined) {
      throw new Error(`No payload text is held for ${ref}`)
    }

    return text
  }

  const writeInProgress = (): Promise<void> =>
    writeFileAtomic(bucketFiles['in-progress'], [...inProgress].map((ref) => `${rawOf(ref)}\n`).join(''))

  return {
    async init() {
      await Promise.all(Object.values(bucketFiles).map((file) => writeFile(file, '')))
    },

    async move(ref, from, to) {
      const text = rawOf(ref)

      if (to === 'in-progress') {
        inProgress.add(ref)
        await writeInProgress()
        return
      }

      await appendFile(bucketFiles[to], `${text}\n`)
      lines.delete(ref)

      if (from === 'in-progress') {
        inProgress.delete(ref)
        await writeInProgress()
      }
    },

    async readPayloads(refs) {
      const items = new Map<string, PayloadItem>()
      for (const ref of refs) {
        const text = lines.get(ref)
        items.set(ref, {ref, ...(text === undefined ? {error: 'Payload not found'} : parsePayload(text))})
      }

      return items
    },

    async repair(states, readOnly) {
      lines.clear()
      inProgress.clear()
      const streams = readOnly
        ? undefined
        : ({
            completed: createWriteStream(bucketFiles.completed),
            failed: createWriteStream(bucketFiles.failed),
            'in-progress': createWriteStream(bucketFiles['in-progress']),
          } satisfies Record<ItemStatus, WriteStream>)

      for await (const {line, text} of readLines(inputPath)) {
        const ref = `line ${line}`
        const status = states.get(ref)?.status

        if (status !== undefined) {
          if (streams !== undefined) {
            await writeLine(streams[status], `${text}\n`)
          }

          if (status === 'in-progress') {
            inProgress.add(ref)
            lines.set(ref, text)
          }
        }
      }

      if (streams !== undefined) {
        await Promise.all(Object.values(streams).map((stream) => closeStream(stream)))
      }
    },

    async *source(skip) {
      for await (const {line, text} of readLines(inputPath)) {
        const ref = `line ${line}`
        if (!skip(ref)) {
          lines.set(ref, text)
          yield {ref, ...parsePayload(text)}
        }
      }
    },
  }
}

function createLayout(kind: RunKind, runDir: string, inputPath: string): Layout {
  return kind === 'folder' ? folderLayout(runDir, inputPath) : jsonlLayout(runDir, inputPath)
}

function stateFileName(ref: string): string {
  const name = ref.replaceAll(/\s+/g, '-')
  // Folder refs are already file names ending in .json.
  return name.toLowerCase().endsWith('.json') ? name : `${name}.json`
}

function describeChanges(previous: ItemState | undefined, patch: StatePatch, at: string): ItemEvent[] {
  const events: ItemEvent[] = []

  if (patch.sentAt !== undefined && patch.sentAt !== previous?.sentAt) {
    events.push({at, type: 'sent'})
  }

  if (patch.runId !== undefined && patch.runStatus !== undefined && patch.runStatus !== previous?.runStatus) {
    events.push({at, runId: patch.runId, status: patch.runStatus, type: 'run-status'})
  }

  return events
}

const ignore: (message: string) => void = () => {}

function describeEvent(event: ItemEvent): string {
  switch (event.type) {
    case 'moved': {
      return `status changed from ${event.from} to ${event.to}`
    }

    case 'run-status': {
      return `run ${event.runId} is ${event.status}`
    }

    case 'sent': {
      return 'webhook sent'
    }
  }
}

type StoreOptions = {
  layout: Layout
  manifest: Manifest
  /** Changes are kept in memory only, so nothing on disk is written or moved. */
  readOnly: boolean
  runDir: string
  states: Map<string, ItemState>
  total: number
}

function createStore({layout, manifest, readOnly, runDir, states, total}: StoreOptions): RunStore {
  let activeSession: SessionRecord | undefined
  // Items handled before a session starts (there are none) would belong to the one about to begin.
  let currentSession = manifest.sessions + 1
  let log = ignore

  const report = (what: string, participle: string, detail: string): void => {
    log(`${what} ${readOnly ? 'would be' : 'was'} ${participle} (${detail})`)
  }

  const writeManifest = async (reason: string): Promise<void> => {
    if (!readOnly) {
      await writeFileAtomic(path.join(runDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2))
    }

    report(MANIFEST_FILE, 'updated', reason)
  }

  const move = async (ref: string, from: Location, to: ItemStatus): Promise<void> => {
    if (!readOnly) {
      await layout.move(ref, from, to)
    }

    report(`Payload ${ref}`, 'moved', `from ${from} to ${to}`)
  }

  const persist = async (state: ItemState, changes: ItemEvent[]): Promise<void> => {
    states.set(state.ref, state)
    if (!readOnly) {
      await writeFileAtomic(path.join(runDir, STATE_DIR, stateFileName(state.ref)), JSON.stringify(state, null, 2))
    }

    report(`State file ${STATE_DIR}/${stateFileName(state.ref)}`, 'updated', changes.map((event) => describeEvent(event)).join(', '))
  }

  const counts = (): RunCounts => {
    const result = {completed: 0, failed: 0, inProgress: 0, pending: 0}
    for (const {status} of states.values()) {
      if (status === 'in-progress') {
        result.inProgress++
      } else {
        result[status]++
      }
    }

    result.pending = Math.max(0, total - result.completed - result.failed - result.inProgress)
    return result
  }

  const sessionCounts = (): {earlier: SessionCounts; thisRun: SessionCounts} => {
    const result = {
      earlier: {completed: 0, failed: 0, inProgress: 0},
      thisRun: {completed: 0, failed: 0, inProgress: 0},
    }

    for (const {session, status} of states.values()) {
      const group = session === currentSession ? result.thisRun : result.earlier
      if (status === 'in-progress') {
        group.inProgress++
      } else {
        group[status]++
      }
    }

    return result
  }

  const transition = async (ref: string, to: 'completed' | 'failed', changes: Partial<ItemState>): Promise<void> => {
    const previous = states.get(ref)
    if (previous?.status === to) {
      return
    }

    const now = new Date().toISOString()
    const from = previous?.status ?? 'pending'
    const newEvents: ItemEvent[] = [...describeChanges(previous, changes, now), {at: now, from, to, type: 'moved'}]
    await persist(
      {
        beganAt: now,
        session: currentSession,
        ...previous,
        ...changes,
        events: [...(previous?.events ?? []), ...newEvents],
        ref,
        status: to,
        updatedAt: now,
      },
      newEvents,
    )
    await move(ref, from, to)
  }

  const update = async (ref: string, patch: StatePatch): Promise<void> => {
    const previous = states.get(ref)
    if (previous !== undefined) {
      const now = new Date().toISOString()
      const newEvents = describeChanges(previous, patch, now)
      await persist({...previous, ...patch, events: [...previous.events, ...newEvents], updatedAt: now}, newEvents)
    }
  }

  return {
    async begin(ref, correlationId) {
      const now = new Date().toISOString()
      const events: ItemEvent[] = [{at: now, from: 'pending', to: 'in-progress', type: 'moved'}]
      await persist(
        {
          beganAt: now,
          correlationId,
          events,
          ref,
          session: currentSession,
          status: 'in-progress',
          updatedAt: now,
        },
        events,
      )
      await move(ref, 'pending', 'in-progress')
    },

    complete: (ref, patch = {}) => transition(ref, 'completed', patch),

    counts,

    dir: runDir,

    fail: (ref, error, patch = {}) => transition(ref, 'failed', {...patch, error}),

    async finishSession(totals) {
      if (activeSession === undefined) {
        return
      }

      const now = new Date().toISOString()
      const after = counts()
      activeSession.after = after
      activeSession.endedAt = now
      activeSession.triggered = {...sessionCounts().thisRun, ...totals}
      manifest.updatedAt = now

      if (after.pending + after.inProgress === 0) {
        manifest.status = 'complete'
        manifest.completedAt = now
      }

      const finished = activeSession.session
      activeSession = undefined
      await writeManifest(`session ${finished} finished, run ${manifest.status}`)
    },

    getState: (ref) => states.get(ref),

    inProgress: () =>
      [...states.values()].filter(
        (state): state is InProgressItem => state.status === 'in-progress' && state.correlationId !== undefined,
      ),

    kind: manifest.kind,

    manifest: () => manifest,

    readPayloads: (refs) => layout.readPayloads(refs),

    sessionCounts,

    setLogger(listener) {
      log = listener
    },

    source: {
      async *items() {
        for await (const item of layout.source((ref) => states.has(ref))) {
          yield item
        }
      },
      total,
    },

    async startSession(settings) {
      const before = counts()
      if (before.pending + before.inProgress === 0) {
        return
      }

      const now = new Date().toISOString()
      manifest.sessions++
      manifest.status = 'incomplete'
      manifest.total = total
      manifest.updatedAt = now
      delete manifest.completedAt
      currentSession = manifest.sessions
      activeSession = {before, session: currentSession, settings, startedAt: now}
      manifest.history.push(activeSession)
      await writeManifest(`session ${currentSession} started`)
      return currentSession
    },

    update,
  }
}

async function loadStates(runDir: string): Promise<Map<string, ItemState>> {
  const dir = path.join(runDir, STATE_DIR)
  const files = (await readdir(dir).catch(() => [] as string[])).filter((name) => name.endsWith('.json'))
  const states = new Map<string, ItemState>()

  for (let start = 0; start < files.length; start += STATE_READ_BATCH) {
    // eslint-disable-next-line no-await-in-loop
    const batch = await Promise.all(
      files.slice(start, start + STATE_READ_BATCH).map(async (name) => {
        const text = await readFile(path.join(dir, name), 'utf8')
        const state = JSON.parse(text) as ItemState
        return {...state, events: state.events ?? [], session: state.session ?? 1}
      }),
    )
    for (const state of batch) {
      states.set(state.ref, state)
    }
  }

  return states
}

async function openRun(runDir: string, manifest: Manifest, readOnly: boolean): Promise<RunStore> {
  // The original input is the only copy of the payloads, so it may have changed since the run started.
  const {total} = await openPayloadSource(manifest.inputPath)
  const layout = createLayout(manifest.kind, runDir, manifest.inputPath)
  const states = await loadStates(runDir)
  await layout.repair(states, readOnly)
  return createStore({layout, manifest, readOnly, runDir, states, total})
}

/** The previous run of this input and webhook, if there is one. With `readOnly`, nothing on disk is ever changed. */
export async function findRun(options: RunOptions, {readOnly = false} = {}): Promise<RunStore | undefined> {
  const runDir = runDirFor(options)
  const text = await readFile(path.join(runDir, MANIFEST_FILE), 'utf8').catch(() => {})

  return text === undefined ? undefined : openRun(runDir, JSON.parse(text) as Manifest, readOnly)
}

/** Move a run's directory aside so the next run of the same input starts fresh. */
export async function archiveRun(runDir: string): Promise<string> {
  const archived = `${runDir}.archived-${new Date().toISOString().replaceAll(/[.:]/g, '-')}`
  await rename(runDir, archived)
  return archived
}

/**
 * Start a run of the input. Any directory already there (a run being replaced, or leftovers with no manifest) is
 * archived first so its state files can never be mistaken for this run's. The input is validated before anything
 * is archived, so a bad path never costs the user their previous run.
 */
export async function createRun(options: CreateRunOptions, {readOnly = false} = {}): Promise<RunStore> {
  const source = await openPayloadSource(options.inputPath)
  const kind: RunKind = (await stat(options.inputPath)).isDirectory() ? 'folder' : 'jsonl'
  const runDir = runDirFor(options)

  const layout = createLayout(kind, runDir, options.inputPath)

  if (!readOnly) {
    if ((await stat(runDir).catch(() => {})) !== undefined) {
      await archiveRun(runDir)
    }

    await mkdir(path.join(runDir, STATE_DIR), {recursive: true})
    await layout.init()
  }

  const now = new Date().toISOString()
  const manifest: Manifest = {
    cliVersion: options.cliVersion,
    createdAt: now,
    history: [],
    inputPath: options.inputPath,
    kind,
    profile: options.profile,
    sessions: 0,
    status: 'incomplete',
    total: source.total,
    updatedAt: now,
    webhook: {id: options.webhookId, name: options.webhook},
  }
  if (!readOnly) {
    await writeFileAtomic(path.join(runDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2))
  }

  return createStore({layout, manifest, readOnly, runDir, states: new Map(), total: source.total})
}
