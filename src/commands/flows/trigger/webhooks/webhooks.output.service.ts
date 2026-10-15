import {appendFile, mkdir, readFile} from 'node:fs/promises'
import path from 'node:path'

import type {FlowRunEvent} from '../../../../types/flows.js'
import type {RunKind} from './webhooks.state.service.js'

import {writeFileAtomic} from './webhooks.state.service.js'

/** One collected output of a run. `name` is the `--collect-output` value it was matched by. */
export type OutputRecord = {
  correlationId: string
  data: unknown
  name: string
  ref: string
  runId: string
}

export type CompletedRun = {correlationId: string; ref: string; runId: string}

export type CollectResult = {
  /** Records written; outputs already in the file from an earlier session are not counted. */
  collected: number
  /** Why the events of some runs could not be read, if that happened. */
  error?: string
  /** Completed runs with nothing to collect. */
  missing: number
}

export type RunOutputs = {
  /** Never throws: a run whose output cannot be read is reported as missing, it does not fail the item. */
  collect: (runs: CompletedRun[]) => Promise<CollectResult>
  /** The file (for a JSONL input) or folder (for a folder of JSON files) the output ends up in. */
  path: string
}

/** The last events of a run are all that is read, as in flows-cli. */
export const OUTPUT_EVENT_WINDOW = 5
const RUN_BATCH_SIZE = 5

const JSONL_FILE = 'output.jsonl'
const FOLDER_NAME = 'output'

function parseJson(text: string | undefined): unknown {
  if (text === undefined) {
    return undefined
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function inputName(inMessages: string | undefined): string | undefined {
  const input = (parseJson(inMessages) as undefined | {in?: {name?: unknown}})?.in
  return typeof input?.name === 'string' ? input.name : undefined
}

function outputData(content: string, contentType: string): undefined | {data: unknown} {
  if (contentType.includes('application/json')) {
    return {data: parseJson(content) ?? content}
  }

  if (contentType.includes('csv')) {
    return {data: content}
  }

  return undefined
}

/**
 * For each name, the data the last result event whose input is named so sent to its `out` port. Only JSON and CSV
 * content is collected, and a name with no such event yields nothing.
 */
export function extractOutputs(events: FlowRunEvent[], names: readonly string[]): Array<{data: unknown; name: string}> {
  const outputs: Array<{data: unknown; name: string}> = []

  for (const name of names) {
    const last = events
      .filter(
        (event) =>
          event.__typename === 'ContentFlowRunActionResultEvent' &&
          event.outMessages !== undefined &&
          inputName(event.inMessages) === name,
      )
      .sort((a, b) => b.sequence - a.sequence)[0]

    const messages = parseJson(last?.outMessages)
    if (!Array.isArray(messages)) {
      continue
    }

    for (const message of messages) {
      const body = isObject(message) && message.port === 'out' && isObject(message.data) ? message.data : undefined
      if (typeof body?.content !== 'string') {
        continue
      }

      const found = outputData(body.content, String(body.contentType ?? '').toLowerCase())
      if (found !== undefined) {
        outputs.push({data: found.data, name})
      }
    }
  }

  return outputs
}

export type OutputCollector = {
  /** Writes the records of one run, skipping any run and name already written. Returns how many were written. */
  collect: (records: OutputRecord[]) => Promise<number>
  path: string
}

const keyOf = ({name, runId}: Pick<OutputRecord, 'name' | 'runId'>): string => JSON.stringify([runId, name])

function isRecord(value: unknown): value is OutputRecord {
  return isObject(value) && typeof value.runId === 'string' && typeof value.name === 'string'
}

/** Every record is appended as a line of `output.jsonl`, so nothing is lost if the process dies. */
async function jsonlCollector(runDir: string): Promise<OutputCollector> {
  const file = path.join(runDir, JSONL_FILE)
  const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n')
  const seen = new Set(
    lines
      .map((line) => parseJson(line))
      .filter((value) => isRecord(value))
      .map((record) => keyOf(record)),
  )

  return {
    async collect(incoming) {
      const fresh = incoming.filter((record) => !seen.has(keyOf(record)))
      for (const record of fresh) {
        seen.add(keyOf(record))
      }

      if (fresh.length > 0) {
        await appendFile(file, fresh.map((record) => `${JSON.stringify(record)}\n`).join(''))
      }

      return fresh.length
    },

    path: file,
  }
}

/** Each source file has an output file of the same name holding an array of the records collected for it. */
function folderCollector(runDir: string): OutputCollector {
  const dir = path.join(runDir, FOLDER_NAME)

  return {
    async collect(incoming) {
      await mkdir(dir, {recursive: true})
      let written = 0

      for (const ref of new Set(incoming.map((record) => record.ref))) {
        const file = path.join(dir, ref)
        // eslint-disable-next-line no-await-in-loop
        const previous = parseJson(await readFile(file, 'utf8').catch(() => ''))
        const records = Array.isArray(previous) ? previous.filter((value) => isRecord(value)) : []
        const seen = new Set(records.map((record) => keyOf(record)))
        const fresh = incoming.filter((record) => record.ref === ref && !seen.has(keyOf(record)))

        if (fresh.length > 0) {
          // eslint-disable-next-line no-await-in-loop
          await writeFileAtomic(file, JSON.stringify([...records, ...fresh], null, 2))
          written += fresh.length
        }
      }

      return written
    },

    path: dir,
  }
}

/** The output has the shape of the input: a JSONL input gives one JSONL file, a folder of JSON files gives a folder. */
export async function createOutputCollector({kind, runDir}: {kind: RunKind; runDir: string}): Promise<OutputCollector> {
  return kind === 'folder' ? folderCollector(runDir) : jsonlCollector(runDir)
}

export type RunOutputsOptions = {
  collector: OutputCollector
  /** Reads the last events of each run; see `OUTPUT_EVENT_WINDOW`. */
  fetchEvents: (runIds: string[]) => Promise<Map<string, FlowRunEvent[]>>
  names: readonly string[]
}

export function createRunOutputs({collector, fetchEvents, names}: RunOutputsOptions): RunOutputs {
  return {
    async collect(runs) {
      const result: CollectResult = {collected: 0, missing: 0}

      for (let start = 0; start < runs.length; start += RUN_BATCH_SIZE) {
        const batch = runs.slice(start, start + RUN_BATCH_SIZE)

        try {
          // eslint-disable-next-line no-await-in-loop
          const eventsByRun = await fetchEvents(batch.map((run) => run.runId))

          for (const {correlationId, ref, runId} of batch) {
            const outputs = extractOutputs(eventsByRun.get(runId) ?? [], names)
            if (outputs.length === 0) {
              result.missing++
            }

            // eslint-disable-next-line no-await-in-loop
            result.collected += await collector.collect(
              outputs.map(({data, name}) => ({correlationId, data, name, ref, runId})),
            )
          }
        } catch (error) {
          result.missing += batch.length
          result.error = error instanceof Error ? error.message : String(error)
        }
      }

      return result
    },

    path: collector.path,
  }
}
