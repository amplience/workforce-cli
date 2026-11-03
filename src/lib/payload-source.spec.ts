import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {PayloadItem} from './payload-source.js'

import {openPayloadSource} from './payload-source.js'
import {UserInputError} from './user-input-error.js'

async function collect(inputPath: string): Promise<{items: PayloadItem[]; total: number}> {
  const source = await openPayloadSource(inputPath)
  const items: PayloadItem[] = []
  for await (const item of source.items()) {
    items.push(item)
  }

  return {items, total: source.total}
}

describe('openPayloadSource', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'payload-source-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('reads a .jsonl file, skipping blank lines and reporting bad records by line number', async () => {
    const file = path.join(dir, 'data.jsonl')
    await writeFile(file, '{"a":1}\n\n{not json}\n[1,2]\n{"b":2}\n')

    const {items, total} = await collect(file)

    expect(total).toBe(4)
    expect(items).toEqual([
      {payload: {a: 1}, ref: 'line 1'},
      {error: expect.stringContaining('Invalid JSON'), ref: 'line 3'},
      {error: 'Payload must be a JSON object', ref: 'line 4'},
      {payload: {b: 2}, ref: 'line 5'},
    ])
  })

  it('reads the .json files in a folder in name order, ignoring other files and subfolders', async () => {
    await writeFile(path.join(dir, 'b.json'), '{"b":1}')
    await writeFile(path.join(dir, 'a.json'), '{"a":1}')
    await writeFile(path.join(dir, 'broken.json'), '{')
    await writeFile(path.join(dir, 'notes.txt'), 'ignored')
    await mkdir(path.join(dir, 'nested'))
    await writeFile(path.join(dir, 'nested', 'c.json'), '{"c":1}')

    const {items, total} = await collect(dir)

    expect(total).toBe(3)
    expect(items.map((item) => item.ref)).toEqual(['a.json', 'b.json', 'broken.json'])
    expect(items[0]).toEqual({payload: {a: 1}, ref: 'a.json'})
    expect(items[2]).toMatchObject({error: expect.stringContaining('Invalid JSON')})
  })

  it('rejects a missing input', async () => {
    await expect(openPayloadSource(path.join(dir, 'missing.jsonl'))).rejects.toThrow(UserInputError)
  })

  it('rejects a file that is not .jsonl', async () => {
    const file = path.join(dir, 'data.json')
    await writeFile(file, '{}')

    await expect(openPayloadSource(file)).rejects.toThrow('must be a .jsonl file or a folder of .json files')
  })
})
