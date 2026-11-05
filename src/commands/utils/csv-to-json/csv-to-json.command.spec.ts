import {captureOutput} from '@oclif/test'
import {mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import UtilsCsvToJson from './csv-to-json.command.js'

const CSV = 'SKU,Name,Price,Images,Stock\nA1,Shirt,9.99,a.png|b.png,yes\nB2,Hat,5,,\n'
const MAPPING = JSON.stringify({
  channel: {value: 'web'},
  images: {column: 'Images', split: '|'},
  inStock: {column: 'Stock', default: false, type: 'boolean'},
  name: {column: 'Name'},
  price: {column: 'Price', type: 'number'},
})

describe('utils csv-to-json', () => {
  let dir: string
  let csvPath: string
  let mappingPath: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'workforce-csv-'))
    csvPath = join(dir, 'input.csv')
    mappingPath = join(dir, 'mapping.json')
    await writeFile(csvPath, CSV)
    await writeFile(mappingPath, MAPPING)
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('writes JSON Lines to stdout by default', async () => {
    const {stdout} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))

    expect(stdout).toMatchInlineSnapshot(`
      "{"channel":"web","images":["a.png","b.png"],"inStock":true,"name":"Shirt","price":9.99}
      {"channel":"web","inStock":false,"name":"Hat","price":5}
      "
    `)
  })

  it('nests values for dotted output keys', async () => {
    await writeFile(
      mappingPath,
      JSON.stringify({'product.images': {column: 'Images', split: '|'}, 'product.name': {column: 'Name'}}),
    )

    const {stdout} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))

    expect(stdout).toMatchInlineSnapshot(`
      "{"product":{"images":["a.png","b.png"],"name":"Shirt"}}
      {"product":{"name":"Hat"}}
      "
    `)
  })

  it('produces the output documented in the command description', async () => {
    await writeFile(
      csvPath,
      [
        'SKU,Name,Price,Images,Stock,Tag_1,Tag_2,Tag_3,SEO Title,SEO Description',
        'A-100,Trail Shirt,29.99,front.png|back.png,yes,outdoor,summer,,Trail Shirt | Acme,"Lightweight, breathable shirt"',
        'B-200,Wool Hat,15,,,winter,,,,',
      ].join('\n'),
    )
    await writeFile(
      mappingPath,
      JSON.stringify({
        channel: {value: 'web'},
        images: {column: 'Images', split: '|'},
        inStock: {column: 'Stock', default: false, type: 'boolean'},
        name: {column: 'Name'},
        price: {column: 'Price', type: 'number'},
        'seo.description': {column: 'SEO Description'},
        'seo.title': {column: 'SEO Title'},
        sku: {column: 'SKU'},
        tags: {columns: ['Tag_1', 'Tag_2', 'Tag_3']},
      }),
    )

    const {stdout} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))

    const records = stdout
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line))

    expect(records).toEqual([
      {
        channel: 'web',
        images: ['front.png', 'back.png'],
        inStock: true,
        name: 'Trail Shirt',
        price: 29.99,
        seo: {description: 'Lightweight, breathable shirt', title: 'Trail Shirt | Acme'},
        sku: 'A-100',
        tags: ['outdoor', 'summer'],
      },
      {channel: 'web', inStock: false, name: 'Wool Hat', price: 15, sku: 'B-200', tags: ['winter']},
    ])
  })

  it('writes JSON Lines to a file', async () => {
    const outFile = join(dir, 'out.jsonl')

    const {stdout} = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--output', outFile]),
    )

    expect(stdout).toBe('')
    expect((await readFile(outFile, 'utf8')).trimEnd().split('\n')).toHaveLength(2)
  })

  it('excludes empty rows from terminal and JSON Lines output', async () => {
    await writeFile(csvPath, 'SKU,Name,Price,Images,Stock\nA1,Shirt,9.99,,yes\n,,,,\nB2,Hat,5,,\n')
    const outFile = join(dir, 'out.jsonl')

    const {stdout} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))
    const fileOutput = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--output', outFile]),
    )

    expect(stdout.trimEnd().split('\n')).toHaveLength(2)
    expect(fileOutput.stdout).toBe('')
    expect((await readFile(outFile, 'utf8')).trimEnd().split('\n')).toHaveLength(2)
  })

  it('writes one JSON file per row named from a column', async () => {
    const outDir = join(dir, 'out')

    await captureOutput(async () =>
      UtilsCsvToJson.run([
        '--csv',
        csvPath,
        '--mapping',
        mappingPath,
        '--format',
        'json',
        '--output',
        outDir,
        '--filename-column',
        'SKU',
      ]),
    )

    expect((await readdir(outDir)).sort()).toEqual(['A1.json', 'B2.json'])
    expect(await readFile(join(outDir, 'A1.json'), 'utf8')).toMatchInlineSnapshot(`
      "{
        "channel": "web",
        "images": [
          "a.png",
          "b.png"
        ],
        "inStock": true,
        "name": "Shirt",
        "price": 9.99
      }
      "
    `)
  })

  it('names files by row number without a filename column', async () => {
    const outDir = join(dir, 'out')

    await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--format', 'json', '--output', outDir]),
    )

    expect((await readdir(outDir)).sort()).toEqual(['1.json', '2.json'])
  })

  it('refuses a non-empty output directory', async () => {
    const {error} = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--format', 'json', '--output', dir]),
    )

    expect(error?.message).toContain('is not empty')
  })

  it('requires --output for json format', async () => {
    const {error} = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--format', 'json']),
    )

    expect(error?.message).toContain('The --output flag is required')
  })

  it('rejects --filename-column with ndjson format', async () => {
    const {error} = await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--filename-column', 'SKU']),
    )

    expect(error?.message).toContain('can only be used with --format json')
  })

  it('reports invalid cell values with row and column', async () => {
    await writeFile(csvPath, 'SKU,Name,Price,Images,Stock\nA1,Shirt,free,,\n')

    const {error} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))

    expect(error?.message).toBe('Row 1, column "Price": cannot convert "free" to number')
  })

  it('reports an invalid mapping file', async () => {
    await writeFile(mappingPath, '{"a": {}}')

    const {error} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath]))

    expect(error?.message).toContain('Mapping "a" must have exactly one of')
  })

  it('does not write files when conversion fails', async () => {
    const outDir = join(dir, 'out')
    await writeFile(csvPath, 'SKU,Name,Price,Images,Stock\nA1,Shirt,free,,\n')

    await captureOutput(async () =>
      UtilsCsvToJson.run(['--csv', csvPath, '--mapping', mappingPath, '--format', 'json', '--output', outDir]),
    )

    await expect(readdir(outDir)).rejects.toThrow('ENOENT')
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

    it('reads the CSV from stdin', async () => {
      pipeStdin(CSV)

      const {stdout} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', '-', '--mapping', mappingPath]))

      expect(stdout.trimEnd().split('\n')).toHaveLength(2)
    })

    it('rejects reading both inputs from stdin', async () => {
      pipeStdin(CSV)

      const {error} = await captureOutput(async () => UtilsCsvToJson.run(['--csv', '-', '--mapping', '-']))

      expect(error?.message).toContain('Only one of --csv and --mapping')
    })
  })
})
