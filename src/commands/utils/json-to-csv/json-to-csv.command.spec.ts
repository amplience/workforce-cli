import {captureOutput} from '@oclif/test'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import UtilsCsvToJson from '../csv-to-json/csv-to-json.command.js'
import UtilsJsonToCsv from './json-to-csv.command.js'

const JSONL = [
  '{"sku":"A-100","name":"Shirt","price":29.99,"tags":["outdoor","summer"],"inStock":true}',
  '{"sku":"B-200","name":"Hat, wool","price":15,"tags":["winter"]}',
].join('\n')

const MAPPING = JSON.stringify({
  inStock: {column: 'Stock', default: false, type: 'boolean'},
  name: {column: 'Name'},
  price: {column: 'Price', type: 'number'},
  sku: {column: 'SKU'},
  tags: {columns: ['Tag_1', 'Tag_2', 'Tag_3']},
})

describe('utils json-to-csv', () => {
  let dir: string
  let inputPath: string
  let mappingPath: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'workforce-json-'))
    inputPath = join(dir, 'input.jsonl')
    mappingPath = join(dir, 'mapping.json')
    await writeFile(inputPath, JSONL)
    await writeFile(mappingPath, MAPPING)
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('writes CSV to stdout by default', async () => {
    const {stdout} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Stock,Name,Price,SKU,Tag_1,Tag_2,Tag_3
      true,Shirt,29.99,A-100,outdoor,summer,
      false,"Hat, wool",15,B-200,winter,,
      "
    `)
  })

  it('writes the CSV to the file given by --file', async () => {
    const file = join(dir, 'out.csv')

    const {stdout} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath, '--file', file]),
    )

    expect(stdout).toBe('')
    expect(await readFile(file, 'utf8')).toMatchInlineSnapshot(`
      "Stock,Name,Price,SKU,Tag_1,Tag_2,Tag_3
      true,Shirt,29.99,A-100,outdoor,summer,
      false,"Hat, wool",15,B-200,winter,,
      "
    `)
  })

  it('reads a folder of .json files in name order, ignoring other files', async () => {
    const jsonDir = join(dir, 'records')
    await mkdir(jsonDir)
    await writeFile(join(jsonDir, 'b.json'), JSON.stringify({sku: 'B2'}, null, 2))
    await writeFile(join(jsonDir, 'a.json'), JSON.stringify({sku: 'A1'}, null, 2))
    await writeFile(join(jsonDir, 'ignored.txt'), 'nope')
    await writeFile(mappingPath, JSON.stringify({sku: {column: 'SKU'}}))

    const {stdout} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', jsonDir, '--mapping', mappingPath]),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "SKU
      A1
      B2
      "
    `)
  })

  it('writes only the heading row when there are no records', async () => {
    await writeFile(inputPath, '')

    const {stdout} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Stock,Name,Price,SKU,Tag_1,Tag_2,Tag_3
      "
    `)
  })

  it('round-trips the output of csv-to-json', async () => {
    const csv =
      'Stock,Name,Price,SKU,Tag_1,Tag_2,Tag_3\ntrue,Shirt,29.99,A-100,outdoor,summer,\nfalse,Hat,15,B-200,winter,,\n'
    const csvPath = join(dir, 'products.csv')
    await writeFile(csvPath, csv)
    const {stdout: jsonLines} = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]),
    )
    await writeFile(inputPath, jsonLines)

    const {stdout} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
    )

    expect(stdout).toBe(csv)
  })

  it('does not require a profile', async () => {
    const {error} = await captureOutput(async () =>
      UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
    )

    expect(error).toBeUndefined()
  })

  describe('errors', () => {
    it('reports a missing input path', async () => {
      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', join(dir, 'missing.json'), '--mapping', mappingPath]),
      )

      expect(error?.message).toContain('Input not found')
    })

    it('rejects a single file that is not .jsonl', async () => {
      const jsonPath = join(dir, 'record.json')
      await writeFile(jsonPath, '{"sku":"A"}')

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', jsonPath, '--mapping', mappingPath]),
      )

      expect(error?.message).toBe(`Input "${jsonPath}" must be a .jsonl file or a folder of .json files`)
    })

    it('rejects a folder without .json files', async () => {
      const emptyDir = join(dir, 'empty')
      await mkdir(emptyDir)

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', emptyDir, '--mapping', mappingPath]),
      )

      expect(error?.message).toBe(`Input folder "${emptyDir}" has no .json files`)
    })

    it('rejects a .json file in a folder that is not an object', async () => {
      const jsonDir = join(dir, 'records')
      await mkdir(jsonDir)
      await writeFile(join(jsonDir, 'a.json'), '[{"sku":"A"}]')

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', jsonDir, '--mapping', mappingPath]),
      )

      expect(error?.message).toBe(`"${join(jsonDir, 'a.json')}" is not a JSON object`)
    })

    it('reports the line of invalid JSON Lines', async () => {
      await writeFile(inputPath, '{"sku":"A"}\n{nope')

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
      )

      expect(error?.message).toBe(`"${inputPath}", line 2 is not valid JSON`)
    })

    it('reports values that cannot be converted', async () => {
      await writeFile(inputPath, '{"price":"free"}')

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
      )

      expect(error?.message).toBe('Row 1, column "Price": cannot convert "free" to number')
    })

    it('reports an invalid mapping', async () => {
      await writeFile(mappingPath, '{"a": {"column": "X"}, "b": {"column": "X"}}')

      const {error} = await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath]),
      )

      expect(error?.message).toContain('Column "X" is mapped more than once')
    })

    it('does not write the file when conversion fails', async () => {
      const file = join(dir, 'out.csv')
      await writeFile(inputPath, '{"price":"free"}')

      await captureOutput(async () =>
        UtilsJsonToCsv.run(['--input', inputPath, '--mapping', mappingPath, '--file', file]),
      )

      await expect(readFile(file)).rejects.toThrow('ENOENT')
    })
  })

  describe('stdin', () => {
    const originalStdin = Object.getOwnPropertyDescriptor(process, 'stdin')

    const pipeStdin = (data: string): void => {
      const stream = {
        isTTY: false,
        setEncoding() {},
        async *[Symbol.asyncIterator]() {
          yield data
        },
      }
      Object.defineProperty(process, 'stdin', {configurable: true, get: () => stream})
    }

    afterEach(() => {
      if (originalStdin) Object.defineProperty(process, 'stdin', originalStdin)
    })

    it('reads the JSON Lines input from stdin', async () => {
      pipeStdin(JSONL)

      const {stdout} = await captureOutput(async () => UtilsJsonToCsv.run(['--input', '-', '--mapping', mappingPath]))

      expect(stdout.trimEnd().split('\n')).toHaveLength(3)
    })

    it('reads the mapping from stdin', async () => {
      pipeStdin(MAPPING)

      const {stdout} = await captureOutput(async () => UtilsJsonToCsv.run(['--input', inputPath, '--mapping', '-']))

      expect(stdout.trimEnd().split('\n')).toHaveLength(3)
    })

    it('rejects reading both inputs from stdin', async () => {
      pipeStdin(JSONL)

      const {error} = await captureOutput(async () => UtilsJsonToCsv.run(['--input', '-', '--mapping', '-']))

      expect(error?.message).toContain('Only one of --input and --mapping')
    })
  })
})
