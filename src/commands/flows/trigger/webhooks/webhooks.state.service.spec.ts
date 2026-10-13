import {mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {archiveRun, createRun, findRun, runDirFor, type RunOptions} from './webhooks.state.service.js'

const read = (...parts: string[]) => readFile(path.join(...parts), 'utf8')

async function collect(store: Awaited<ReturnType<typeof createRun>>) {
  const items = []
  for await (const item of store.source.items()) {
    items.push(item)
  }

  return items
}

describe('webhooks run state', () => {
  let root: string
  let jsonl: string
  let folder: string
  let options: RunOptions

  const optionsFor = (inputPath: string): RunOptions => ({
    inputPath,
    profile: 'dev',
    stateDir: path.join(root, 'state'),
    webhook: 'orders',
  })

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'trigger-state-'))
    jsonl = path.join(root, 'data.jsonl')
    folder = path.join(root, 'payloads')
    await writeFile(jsonl, '{"id":1}\n\n{"id":2}\nnot json\n')
    await mkdir(folder)
    await writeFile(path.join(folder, 'a.json'), '{"id":"a"}')
    await writeFile(path.join(folder, 'b.json'), '{"id":"b"}')
    await writeFile(path.join(folder, 'notes.txt'), 'ignored')
    options = optionsFor(jsonl)
  })

  afterEach(async () => {
    await rm(root, {force: true, recursive: true})
  })

  describe('JSONL input', () => {
    it('does not copy the input and leaves the original untouched', async () => {
      const store = await createRun(options)

      expect(store.dir).toBe(runDirFor(options))
      expect(store.kind).toBe('jsonl')
      expect(store.source.total).toBe(3)
      expect(await readdir(store.dir)).toEqual([
        'completed.jsonl',
        'failed.jsonl',
        'in-progress.jsonl',
        'run.json',
        'state',
      ])
      expect(await read(jsonl)).toBe('{"id":1}\n\n{"id":2}\nnot json\n')
      expect(await read(store.dir, 'in-progress.jsonl')).toBe('')
    })

    it('treats every item without state as pending', async () => {
      const store = await createRun(options)

      expect((await collect(store)).map((item) => item.ref)).toEqual(['line 1', 'line 3', 'line 4'])
      expect(store.counts()).toEqual({completed: 0, failed: 0, inProgress: 0, pending: 3})
    })

    it('keeps the lines of each bucket in its own jsonl file as items move', async () => {
      const store = await createRun(options)
      await collect(store)

      await store.begin('line 1', 'id-1')
      await store.begin('line 3', 'id-3')
      expect(await read(store.dir, 'in-progress.jsonl')).toBe('{"id":1}\n{"id":2}\n')

      await store.complete('line 1', {runId: 'run-1', runStatus: 'COMPLETE'})
      await store.fail('line 3', {message: 'boom', status: 500})
      await store.fail('line 4', {message: 'Invalid JSON'})

      expect(await read(store.dir, 'in-progress.jsonl')).toBe('')
      expect(await read(store.dir, 'completed.jsonl')).toBe('{"id":1}\n')
      expect(await read(store.dir, 'failed.jsonl')).toBe('{"id":2}\nnot json\n')
      expect(store.counts()).toEqual({completed: 1, failed: 2, inProgress: 0, pending: 0})
    })

    it('writes a state file per line', async () => {
      const store = await createRun(options)
      await collect(store)
      await store.begin('line 1', 'id-1')
      await store.update('line 1', {runId: 'run-1', runStatus: 'RUNNING'})

      expect(await readdir(path.join(store.dir, 'state'))).toEqual(['line-1.json'])
      expect(JSON.parse(await read(store.dir, 'state', 'line-1.json'))).toMatchObject({
        correlationId: 'id-1',
        ref: 'line 1',
        runId: 'run-1',
        runStatus: 'RUNNING',
        status: 'in-progress',
      })
    })

    it('records what happened to an item in its state file, oldest first', async () => {
      const store = await createRun(options)
      await collect(store)
      await store.begin('line 1', 'id-1')
      await store.update('line 1', {sentAt: '2026-01-01T00:00:00.000Z'})
      await store.update('line 1', {runId: 'run-1', runStatus: 'RUNNING'})
      await store.update('line 1', {runId: 'run-1', runStatus: 'RUNNING'})
      await store.complete('line 1', {runId: 'run-1', runStatus: 'COMPLETE'})

      const {events} = JSON.parse(await read(store.dir, 'state', 'line-1.json'))

      expect(events.map(({at: _at, ...event}: Record<string, unknown>) => event)).toEqual([
        {from: 'pending', to: 'in-progress', type: 'moved'},
        {type: 'sent'},
        {runId: 'run-1', status: 'RUNNING', type: 'run-status'},
        {runId: 'run-1', status: 'COMPLETE', type: 'run-status'},
        {from: 'in-progress', to: 'completed', type: 'moved'},
      ])
    })

    it('resumes with only the items that have no state, keeping in-progress items in progress', async () => {
      const first = await createRun(options)
      await collect(first)
      await first.begin('line 1', 'id-1')
      await first.complete('line 1')
      await first.begin('line 3', 'id-3')

      const resumed = await findRun(options)

      expect(resumed?.counts()).toEqual({completed: 1, failed: 0, inProgress: 1, pending: 1})
      expect((await collect(resumed!)).map((item) => item.ref)).toEqual(['line 4'])
      expect(resumed?.inProgress().map(({correlationId, ref}) => ({correlationId, ref}))).toEqual([
        {correlationId: 'id-3', ref: 'line 3'},
      ])
      expect(await resumed?.readPayloads(['line 3'])).toEqual(new Map([['line 3', {payload: {id: 2}, ref: 'line 3'}]]))
    })

    it('rebuilds the bucket files from the item states after a crash between the two writes', async () => {
      const first = await createRun(options)
      await collect(first)
      await first.begin('line 1', 'id-1')
      // The state is written before the line is moved, so a crash leaves them disagreeing.
      await writeFile(
        path.join(first.dir, 'state', 'line-3.json'),
        JSON.stringify({beganAt: 'x', ref: 'line 3', status: 'completed', updatedAt: 'x'}),
      )

      const resumed = await findRun(options)

      expect(await read(first.dir, 'in-progress.jsonl')).toBe('{"id":1}\n')
      expect(await read(first.dir, 'completed.jsonl')).toBe('{"id":2}\n')
      expect(resumed?.counts()).toMatchObject({completed: 1, inProgress: 1})
    })
  })

  describe('folder input', () => {
    beforeEach(() => {
      options = optionsFor(folder)
    })

    it('does not copy the files, and only counts the json ones', async () => {
      const store = await createRun(options)

      expect(store.kind).toBe('folder')
      expect(store.source.total).toBe(2)
      expect(await readdir(store.dir)).toEqual(['completed', 'failed', 'in-progress', 'run.json', 'state'])
      expect(await readdir(path.join(store.dir, 'in-progress'))).toEqual([])
      expect(await readdir(folder)).toEqual(['a.json', 'b.json', 'notes.txt'])
    })

    it('copies files into the state folders as they are processed and never touches the originals', async () => {
      const store = await createRun(options)

      await store.begin('a.json', 'id-a')
      expect(await readdir(path.join(store.dir, 'in-progress'))).toEqual(['a.json'])

      await store.complete('a.json', {runId: 'run-a', runStatus: 'COMPLETE'})
      await store.fail('b.json', {message: 'bad', status: 400})

      expect(await readdir(path.join(store.dir, 'in-progress'))).toEqual([])
      expect(await readdir(path.join(store.dir, 'completed'))).toEqual(['a.json'])
      expect(await readdir(path.join(store.dir, 'failed'))).toEqual(['b.json'])
      expect(await readdir(path.join(store.dir, 'state'))).toEqual(['a.json.json', 'b.json.json'])
      expect(await readdir(folder)).toEqual(['a.json', 'b.json', 'notes.txt'])
      expect(await read(store.dir, 'completed', 'a.json')).toBe('{"id":"a"}')
      expect(store.counts()).toEqual({completed: 1, failed: 1, inProgress: 0, pending: 0})
    })

    it('only yields files that are still pending when resumed', async () => {
      const first = await createRun(options)
      await first.begin('a.json', 'id-a')

      const resumed = await findRun(options)

      expect((await collect(resumed!)).map((item) => item.ref)).toEqual(['b.json'])
      expect(await resumed?.readPayloads(['a.json'])).toEqual(
        new Map([['a.json', {payload: {id: 'a'}, ref: 'a.json'}]]),
      )
    })

    it('puts files in the folder their state says they belong in after a crash', async () => {
      const first = await createRun(options)
      await first.begin('a.json', 'id-a')
      // Crash after the state was written as failed but before the file was copied.
      await writeFile(
        path.join(first.dir, 'state', 'b.json.json'),
        JSON.stringify({beganAt: 'x', ref: 'b.json', status: 'failed', updatedAt: 'x'}),
      )
      // A file left in the wrong folder, though its state says it is still in progress.
      await rename(path.join(first.dir, 'in-progress', 'a.json'), path.join(first.dir, 'completed', 'a.json'))

      await findRun(options)

      expect(await readdir(path.join(first.dir, 'failed'))).toEqual(['b.json'])
      expect(await readdir(path.join(first.dir, 'in-progress'))).toEqual(['a.json'])
    })

    it('reports a clear error when the original input is gone', async () => {
      await createRun(options)
      await rm(folder, {force: true, recursive: true})

      await expect(findRun(options)).rejects.toThrow('Input not found')
    })
  })

  describe('previous runs', () => {
    it('finds nothing when the input has not been run before', async () => {
      expect(await findRun(options)).toBeUndefined()
    })

    it('keeps separate runs for different inputs and webhooks', () => {
      expect(runDirFor(optionsFor(folder))).not.toBe(runDirFor(options))
      expect(runDirFor({...options, webhook: 'other'})).not.toBe(runDirFor(options))
      expect(runDirFor({...options, profile: 'other'})).not.toBe(runDirFor(options))
    })

    it('archives the previous run when replacing it, so the next find starts clean', async () => {
      const first = await createRun(options)
      await collect(first)
      await first.begin('line 1', 'id-1')

      const second = await createRun(options, first)

      expect(second.counts()).toEqual({completed: 0, failed: 0, inProgress: 0, pending: 3})
      expect((await collect(second)).map((item) => item.ref)).toEqual(['line 1', 'line 3', 'line 4'])
      const siblings = await readdir(path.dirname(second.dir))
      expect(siblings.filter((name) => name.includes('.archived-'))).toHaveLength(1)
    })

    it('does not archive the previous run when the input is invalid', async () => {
      const first = await createRun(options)

      await expect(createRun({...options, inputPath: path.join(root, 'missing.jsonl')}, first)).rejects.toThrow(
        'Input not found',
      )
      expect(await findRun(options)).toBeDefined()
    })

    it('archives a run directory with a timestamp', async () => {
      const first = await createRun(options)

      const archived = await archiveRun(first.dir)

      expect(archived).toMatch(/\.archived-\d{4}-\d{2}-\d{2}T/)
      expect(await findRun(options)).toBeUndefined()
    })
  })
})
