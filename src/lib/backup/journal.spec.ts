import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {Journal, JOURNAL_FILE} from './journal.js'

describe('Journal', () => {
  let dir: string

  const lines = async (): Promise<Array<Record<string, unknown>>> => {
    const contents = await readFile(path.join(dir, JOURNAL_FILE), 'utf8')
    return contents
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  }

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'workforce-cli-journal-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('is absent when no backup is being taken', () => {
    const noDir: string | undefined = undefined

    expect(Journal.open(noDir)).toBeUndefined()
  })

  it('records each operation with the id it acted on', async () => {
    const journal = Journal.open(dir)

    journal?.record({action: 'created', kind: 'tone', label: 'New tone', targetId: 'tone-1'})

    expect(await lines()).toEqual([
      {
        action: 'created',
        event: 'operation',
        kind: 'tone',
        label: 'New tone',
        targetId: 'tone-1',
        ts: expect.any(String),
        v: 1,
      },
    ])
  })

  it('marks a finished run so an interrupted one is distinguishable', async () => {
    const journal = Journal.open(dir)

    journal?.record({action: 'updated', kind: 'tone'})
    journal?.complete()

    expect((await lines()).at(-1)).toMatchObject({event: 'completed'})
  })

  it('leaves an interrupted run without a completion marker', async () => {
    const journal = Journal.open(dir)

    journal?.record({action: 'updated', kind: 'tone'})

    expect((await lines()).some((line) => line.event === 'completed')).toBe(false)
  })

  it('never throws mid-run when a record cannot be written', async () => {
    const journal = Journal.open(dir)
    await rm(dir, {force: true, recursive: true})
    await writeFile(dir, 'not a directory')

    expect(() => journal?.record({action: 'created', kind: 'tone'})).not.toThrow()
  })
})
