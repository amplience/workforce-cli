import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {parseJsonLines, parseJsonObject, readJsonRecords} from './read-json-input.service.js'

const noStdin = async () => ''

describe('read-json-input', () => {
  describe('parseJsonLines', () => {
    it('reads JSON Lines, skipping blank lines', () => {
      expect(parseJsonLines('{"a":1}\n\n{"a":2}\n', 'src')).toEqual([{a: 1}, {a: 2}])
    })

    it('returns no records for empty content', () => {
      expect(parseJsonLines('  \n', 'src')).toEqual([])
    })

    it.each([
      ['an invalid line', '{"a":1}\n{nope', 'src, line 2 is not valid JSON'],
      ['a non-object line', '{"a":1}\n[1]', 'src, line 2 is not a JSON object'],
    ])('rejects %s', (_label, contents, message) => {
      expect(() => parseJsonLines(contents, 'src')).toThrow(message)
    })
  })

  describe('parseJsonObject', () => {
    it('reads a pretty-printed object', () => {
      expect(parseJsonObject('{\n  "a": 1\n}', 'src')).toEqual({a: 1})
    })

    it.each([
      ['invalid JSON', '{nope', 'src is not valid JSON'],
      ['an array', '[{"a":1}]', 'src is not a JSON object'],
      ['a non-object', '"text"', 'src is not a JSON object'],
    ])('rejects %s', (_label, contents, message) => {
      expect(() => parseJsonObject(contents, 'src')).toThrow(message)
    })
  })

  describe('readJsonRecords', () => {
    let dir: string

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'workforce-read-json-'))
    })

    afterEach(async () => {
      await rm(dir, {force: true, recursive: true})
    })

    it('reads a .jsonl file', async () => {
      const file = join(dir, 'records.JSONL')
      await writeFile(file, '{"n":1}\n{"n":2}\n')

      expect(await readJsonRecords(file, noStdin)).toEqual([{n: 1}, {n: 2}])
    })

    it('reads JSON Lines from stdin for "-"', async () => {
      expect(await readJsonRecords('-', async () => '{"n":1}\n{"n":2}')).toEqual([{n: 1}, {n: 2}])
    })

    it('reports stdin as the source of invalid lines', async () => {
      await expect(readJsonRecords('-', async () => '{nope')).rejects.toThrow('stdin, line 1 is not valid JSON')
    })

    it('reads .json files from a folder in name order, ignoring other files', async () => {
      const subDir = join(dir, 'sub')
      await mkdir(subDir)
      await writeFile(join(subDir, 'b.JSON'), '{"n":"b"}')
      await writeFile(join(subDir, 'a.json'), '{"n":"a"}')
      await writeFile(join(subDir, 'c.jsonl'), '{"n":"c"}')
      await writeFile(join(subDir, 'd.txt'), 'ignored')

      expect(await readJsonRecords(subDir, noStdin)).toEqual([{n: 'a'}, {n: 'b'}])
    })

    it('rejects a missing path', async () => {
      await expect(readJsonRecords(join(dir, 'missing.jsonl'), noStdin)).rejects.toThrow('Input not found')
    })

    it('rejects a single file that is not .jsonl', async () => {
      const file = join(dir, 'a.json')
      await writeFile(file, '{}')

      await expect(readJsonRecords(file, noStdin)).rejects.toThrow('must be a .jsonl file or a folder of .json files')
    })

    it('rejects a folder without .json files', async () => {
      await writeFile(join(dir, 'a.txt'), 'x')

      await expect(readJsonRecords(dir, noStdin)).rejects.toThrow('has no .json files')
    })
  })
})
