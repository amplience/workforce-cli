import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {ImportRecordOptions, Snapshotter} from './import-record.js'

import {ImportRecord} from './import-record.js'
import {readManifest} from './manifest.js'

function baseOptions(dir: string, overrides: Partial<ImportRecordOptions> = {}): ImportRecordOptions {
  return {
    argv: ['flows', 'import', '--file', 'export.jsonl'],
    cliVersion: '1.2.3',
    commandId: 'flows import',
    entityKind: 'flow',
    format: 'ndjson',
    hubId: 'hub-1',
    overrideDir: dir,
    profile: 'dev',
    snapshot: async () => ({collection: new Map(), missing: []}),
    ...overrides,
  }
}

/** A snapshotter that echoes back each requested ref as a minimal entity. */
function echoSnapshotter(): Snapshotter {
  return async (refs) => ({
    collection: new Map([[refs[0].kind, new Map(refs.map((ref) => [ref.id, {id: ref.id, label: ref.id}]))]]),
    missing: [],
  })
}

/** An echoing snapshotter that also tracks how many times it was invoked. */
function countingSnapshotter(): {calls: () => number; snapshotter: Snapshotter} {
  let calls = 0
  const snapshotter: Snapshotter = async (refs) => {
    calls += 1
    return {collection: new Map([[refs[0].kind, new Map(refs.map((ref) => [ref.id, {id: ref.id}]))]]), missing: []}
  }

  return {calls: () => calls, snapshotter}
}

describe('ImportRecord', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'workforce-import-record-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  describe('disabled', () => {
    it('is a no-op for snapshot, record and finish', async () => {
      const record = ImportRecord.disabled()

      const outcome = await record.snapshot('flow', [{id: 'flow-1'}])
      record.record('flow', {action: 'created', targetId: 'flow-1'})
      const summary = await record.finish()

      expect(outcome).toEqual({missing: [], written: []})
      expect(summary).toBeUndefined()
      expect(record.dir).toBeUndefined()
    })
  })

  describe('open', () => {
    it('throws when the target directory already has files, before writing anything', async () => {
      await writeFile(path.join(dir, 'existing.txt'), 'x', 'utf8')

      await expect(ImportRecord.open(baseOptions(dir))).rejects.toThrow('is not empty')
    })

    it('snapshots entities to a per-kind file, merging repeated calls for the same kind', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      const first = await record.snapshot('flow', [{id: 'flow-1'}])
      const second = await record.snapshot('flow', [{id: 'flow-2'}])

      expect(first.written).toEqual([{count: 1, file: path.join(dir, 'flows.jsonl'), kind: 'flow'}])
      expect(second.written).toEqual([{count: 2, file: path.join(dir, 'flows.jsonl'), kind: 'flow'}])

      const contents = await readFile(path.join(dir, 'flows.jsonl'), 'utf8')
      expect(contents.trim().split('\n')).toHaveLength(2)
    })

    it('does not re-report a kind whose backed-up count is unchanged from an earlier stage', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      const first = await record.snapshot('extension', [{id: 'ext-1'}])
      const second = await record.snapshot('extension-release', [{id: 'release-1'}])

      expect(first.written).toEqual([{count: 1, file: path.join(dir, 'extensions.jsonl'), kind: 'extension'}])
      expect(second.written).toEqual([
        {count: 1, file: path.join(dir, 'extension-releases.jsonl'), kind: 'extension-release'},
      ])
    })

    it('never re-snapshots an id already captured earlier in the run', async () => {
      const {calls, snapshotter} = countingSnapshotter()
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: snapshotter}))

      await record.snapshot('flow', [{id: 'flow-1'}])
      const second = await record.snapshot('flow', [{id: 'flow-1'}])

      expect(calls()).toBe(1)
      expect(second).toEqual({missing: [], written: []})
    })

    it('skips the fetch entirely when there is nothing to snapshot', async () => {
      const {calls, snapshotter} = countingSnapshotter()
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: snapshotter}))

      const outcome = await record.snapshot('flow', [])

      expect(calls()).toBe(0)
      expect(outcome).toEqual({missing: [], written: []})
    })

    it('links an updated outcome to its snapshot file in the journal', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      await record.snapshot('flow', [{id: 'existing-flow'}])
      record.record('flow', {action: 'updated', label: 'Flow A', sourceId: 'src-1', targetId: 'existing-flow'})
      record.record('flow', {action: 'created', label: 'Flow B', sourceId: 'src-2', targetId: 'new-flow'})
      await record.finish()

      const lines = (await readFile(path.join(dir, 'journal.jsonl'), 'utf8')).trim().split('\n')
      const [updated, created] = lines.map((line) => JSON.parse(line) as Record<string, unknown>)

      expect(updated.previous).toEqual({file: 'flows.jsonl', id: 'existing-flow'})
      expect(created.previous).toBeUndefined()
    })

    it('links a deleted outcome to its snapshot file in the journal', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      await record.snapshot('flow', [{id: 'existing-flow'}])
      record.record('flow', {action: 'deleted', label: 'Flow A', sourceId: 'src-1', targetId: 'existing-flow'})
      await record.finish()

      const lines = (await readFile(path.join(dir, 'journal.jsonl'), 'utf8')).trim().split('\n')
      const [deleted] = lines.map((line) => JSON.parse(line) as Record<string, unknown>)

      expect(deleted.previous).toEqual({file: 'flows.jsonl', id: 'existing-flow'})
    })

    it('writes a manifest and reports the backup location when the main entity kind was overwritten', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      await record.snapshot('flow', [{id: 'existing-flow'}])
      record.record('flow', {action: 'updated', targetId: 'existing-flow'})
      const summary = await record.finish()

      const manifest = await readManifest(dir)
      expect(manifest.snapshots).toEqual({flow: 1})
      expect(summary?.hint.join('\n')).toContain(dir)
    })

    it('reports nothing was backed up when no existing entities were overwritten', async () => {
      const record = await ImportRecord.open(baseOptions(dir))

      record.record('flow', {action: 'created', targetId: 'new-flow'})
      const summary = await record.finish()

      expect(summary?.snapshots).toEqual({})
      expect(summary?.hint.join('\n')).toContain('nothing was backed up')
    })

    it('reports dependency-only backups by location', async () => {
      const record = await ImportRecord.open(baseOptions(dir, {snapshot: echoSnapshotter()}))

      await record.snapshot('brand', [{id: 'existing-brand'}])
      const summary = await record.finish()

      expect(summary?.snapshots).toEqual({brand: 1})
      expect(summary?.hint.join('\n')).toContain(dir)
    })
  })
})
