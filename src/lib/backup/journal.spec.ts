import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {ImportOutcome} from '../import/importer.js'

import {RunJournal} from './journal.js'

describe('RunJournal', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'workforce-journal-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('is a no-op when disabled', async () => {
    const journal = RunJournal.disabled()

    journal.record('flow', {action: 'created', targetId: 'new-id'})
    await journal.close()

    expect(journal.length).toBe(0)
  })

  it('appends one line per entry with an incrementing seq and timestamp', async () => {
    const journal = RunJournal.open(dir)

    journal.record('flow', {action: 'created', label: 'Flow A', sourceId: 'src-1', targetId: 'target-1'})
    journal.record(
      'flow',
      {action: 'updated', label: 'Flow B', sourceId: 'src-2', targetId: 'target-2'},
      {
        file: 'flows.jsonl',
        id: 'target-2',
      },
    )
    await journal.close()

    const lines = (await readFile(path.join(dir, 'journal.jsonl'), 'utf8')).trim().split('\n')
    expect(lines).toHaveLength(2)

    const first = JSON.parse(lines[0]) as Record<string, unknown>
    expect(first).toMatchObject({action: 'created', kind: 'flow', label: 'Flow A', seq: 1, v: 1})
    expect(first.at).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    const second = JSON.parse(lines[1]) as Record<string, unknown>
    expect(second).toMatchObject({
      action: 'updated',
      previous: {file: 'flows.jsonl', id: 'target-2'},
      seq: 2,
    })
  })

  it('omits undefined optional fields rather than writing them as null', async () => {
    const journal = RunJournal.open(dir)

    journal.record('audience', {action: 'skipped', reason: 'already exists'})
    await journal.close()

    const line = (await readFile(path.join(dir, 'journal.jsonl'), 'utf8')).trim()
    const entry = JSON.parse(line) as Record<string, unknown>

    expect(entry).not.toHaveProperty('error')
    expect(entry).not.toHaveProperty('label')
    expect(entry).not.toHaveProperty('sourceId')
    expect(entry).not.toHaveProperty('targetId')
    expect(entry).not.toHaveProperty('previous')
  })

  it('keeps entries from a partial run when the process stops mid-way', async () => {
    const journal = RunJournal.open(dir)
    const outcomes: ImportOutcome[] = [
      {action: 'created', sourceId: 'a', targetId: 'ta'},
      {action: 'created', sourceId: 'b', targetId: 'tb'},
    ]

    for (const outcome of outcomes) {
      journal.record('flow', outcome)
    }

    await journal.close()

    const lines = (await readFile(path.join(dir, 'journal.jsonl'), 'utf8')).trim().split('\n')
    expect(lines).toHaveLength(2)
  })
})
