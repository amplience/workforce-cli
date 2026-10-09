import {describe, expect, it} from 'vitest'

import type {Mapping} from '../../../types/csv-to-json.js'

import {
  assertColumnsExist,
  buildFileNames,
  convertCell,
  convertTable,
  getMappedColumns,
  mapRow,
  parseCsv,
  parseMapping,
} from './csv-to-json.service.js'

const location = {column: 'Price', rowNumber: 3}

const toRow = (cells: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(cells).map(([column, cell]) => [column, [cell]]))

describe('csv-to-json service', () => {
  describe('parseMapping', () => {
    it('accepts the documented mapping shapes', () => {
      const raw = JSON.stringify({
        channel: {value: 'web'},
        images: {column: 'Images', split: '|'},
        inStock: {column: 'Stock', default: false, type: 'boolean'},
        name: {column: 'Name'},
        tags: {columns: ['Tag_1', 'Tag_2']},
      })

      expect(Object.keys(parseMapping(raw))).toEqual(['channel', 'images', 'inStock', 'name', 'tags'])
    })

    it.each([
      ['not json', '{', 'Mapping file is not valid JSON'],
      ['an empty object', '{}', 'Mapping must be a non-empty JSON object'],
      ['an array', '[]', 'Mapping must be a non-empty JSON object'],
      ['a non-object field', '{"a": "Name"}', 'Mapping "a" must be an object'],
      ['no source', '{"a": {}}', 'Mapping "a" must have exactly one of'],
      ['two sources', '{"a": {"column": "x", "value": 1}}', 'Mapping "a" must have exactly one of'],
      ['an unknown type', '{"a": {"column": "x", "type": "date"}}', 'invalid type "date"'],
      ['an empty split', '{"a": {"column": "x", "split": ""}}', '"split" must be a non-empty string'],
      [
        'split with default',
        '{"a": {"column": "x", "split": ",", "default": "y"}}',
        'cannot combine "split" and "default"',
      ],
      ['a mistyped default', '{"a": {"column": "x", "type": "number", "default": "1"}}', '"default" must be a number'],
      ['empty columns', '{"a": {"columns": []}}', '"columns" must be a non-empty array'],
      ['an object value', '{"a": {"value": {}}}', '"value" must be a string, number or boolean'],
      ['an unknown option', '{"a": {"column": "x", "splt": "|"}}', 'Mapping "a" has unknown option(s): splt'],
      ['an empty path segment', '{"a..b": {"value": 1}}', 'Mapping "a..b" has an empty path segment'],
      ['a trailing dot', '{"a.": {"value": 1}}', 'Mapping "a." has an empty path segment'],
      ['a prototype segment', '{"a.__proto__": {"value": 1}}', 'cannot use "__proto__" as a path segment'],
      [
        'a key nested under a value key',
        '{"a": {"value": 1}, "a.b": {"value": 2}}',
        'Mapping "a.b" conflicts with "a"',
      ],
      [
        'a key nested under a value key (reverse order)',
        '{"a.b": {"value": 2}, "a": {"value": 1}}',
        'Mapping "a.b" conflicts with "a"',
      ],
    ])('rejects %s', (_label, raw, message) => {
      expect(() => parseMapping(raw)).toThrow(message)
    })
  })

  describe('parseCsv', () => {
    it('parses headings and rows, handling BOM, quotes and blank lines', () => {
      const table = parseCsv('\uFEFFName,Notes\n"Smith, J","a ""quoted"" word"\n\nLee,\n')

      expect(table.headers).toEqual(['Name', 'Notes'])
      expect(table.rows).toEqual([
        {Name: ['Smith, J'], Notes: ['a "quoted" word']},
        {Name: ['Lee'], Notes: ['']},
      ])
    })

    it('collects repeated headings into one column', () => {
      const table = parseCsv('URL,Keyword,Keyword,Keyword\n/a,x,y,\n/b,,,z')

      expect(table.headers).toEqual(['URL', 'Keyword'])
      expect(table.rows).toEqual([
        {Keyword: ['x', 'y', ''], URL: ['/a']},
        {Keyword: ['', '', 'z'], URL: ['/b']},
      ])
    })

    it('rejects an empty file', () => {
      expect(() => parseCsv('')).toThrow('CSV is empty')
    })

    it('rejects empty headings', () => {
      expect(() => parseCsv('a,\n1,2')).toThrow('empty column name')
    })

    it('rejects rows with the wrong number of cells', () => {
      expect(() => parseCsv('a,b\n1')).toThrow('Could not parse CSV')
    })
  })

  describe('convertCell', () => {
    it('keeps strings untouched', () => {
      expect(convertCell(' 007 ', 'string', location)).toBe(' 007 ')
    })

    it('converts numbers', () => {
      expect(convertCell(' 12.5 ', 'number', location)).toBe(12.5)
    })

    it.each(['abc', 'Infinity', ' '])('rejects "%s" as a number', (raw) => {
      expect(() => convertCell(raw, 'number', location)).toThrow(
        `Row 3, column "Price": cannot convert "${raw}" to number`,
      )
    })

    it.each([
      ['TRUE', true],
      ['yes', true],
      ['1', true],
      ['False', false],
      ['no', false],
      ['0', false],
    ])('converts "%s" to boolean %s', (raw, expected) => {
      expect(convertCell(raw, 'boolean', location)).toBe(expected)
    })

    it('rejects unknown booleans', () => {
      expect(() => convertCell('maybe', 'boolean', location)).toThrow('cannot convert "maybe" to boolean')
    })
  })

  describe('mapRow', () => {
    const mapping: Mapping = {
      channel: {value: 'web'},
      images: {column: 'Images', split: '|'},
      inStock: {column: 'Stock', default: false, type: 'boolean'},
      name: {column: 'Name'},
      price: {column: 'Price', type: 'number'},
      tags: {columns: ['Tag1', 'Tag2', 'Tag3']},
    }

    it('maps every field type', () => {
      const row = toRow({
        Images: 'a.png| b.png |',
        Name: 'Shirt',
        Price: '9.99',
        Stock: 'yes',
        Tag1: 'x',
        Tag2: '',
        Tag3: 'z',
      })

      expect(mapRow(row, mapping, 1)).toEqual({
        channel: 'web',
        images: ['a.png', 'b.png'],
        inStock: true,
        name: 'Shirt',
        price: 9.99,
        tags: ['x', 'z'],
      })
    })

    it('uses defaults and omits other empty cells', () => {
      const row = toRow({Images: '', Name: '', Price: '', Stock: '', Tag1: '', Tag2: '', Tag3: ''})

      expect(mapRow(row, mapping, 1)).toEqual({channel: 'web', inStock: false})
    })

    describe('repeated headings', () => {
      const keywords: Mapping = {keywords: {column: 'Keyword'}}

      it('combines non-blank cells into an array', () => {
        expect(mapRow({Keyword: ['x', '', 'z']}, keywords, 1)).toEqual({keywords: ['x', 'z']})
      })

      it('omits the key when every cell is blank', () => {
        expect(mapRow({Keyword: ['', '']}, keywords, 1)).toEqual({})
      })

      it('applies the type to each cell', () => {
        const typed: Mapping = {sizes: {column: 'Size', type: 'number'}}

        expect(mapRow({Size: ['1', '2']}, typed, 1)).toEqual({sizes: [1, 2]})
      })

      it('splits each cell when split is set', () => {
        const split: Mapping = {tags: {column: 'Tag', split: ','}}

        expect(mapRow({Tag: ['a,b', 'c']}, split, 1)).toEqual({tags: ['a', 'b', 'c']})
      })

      it('includes every cell of a repeated heading in columns mappings', () => {
        expect(mapRow({A: ['1', '2'], B: ['3']}, {all: {columns: ['A', 'B']}}, 1)).toEqual({all: ['1', '2', '3']})
      })
    })

    it('applies the type to array items and reports the row and column', () => {
      const typed: Mapping = {sizes: {column: 'Sizes', split: ',', type: 'number'}}

      expect(mapRow(toRow({Sizes: '1, 2'}), typed, 1)).toEqual({sizes: [1, 2]})
      expect(() => mapRow(toRow({Sizes: '1,x'}), typed, 4)).toThrow(
        'Row 4, column "Sizes": cannot convert "x" to number',
      )
    })

    describe('nested keys', () => {
      const nested: Mapping = {
        'seo.description': {column: 'Desc'},
        'seo.title': {column: 'Title'},
        'stock.level': {column: 'Level', type: 'number'},
        'stock.tracked': {column: 'Tracked', default: true, type: 'boolean'},
      }

      it('merges sibling keys into one nested object', () => {
        const row = toRow({Desc: 'd', Level: '3', Title: 't', Tracked: 'no'})

        expect(mapRow(row, nested, 1)).toEqual({seo: {description: 'd', title: 't'}, stock: {level: 3, tracked: false}})
      })

      it('omits a parent when all of its children are empty', () => {
        const row = toRow({Desc: '', Level: '', Title: '', Tracked: ''})

        expect(mapRow(row, nested, 1)).toEqual({stock: {tracked: true}})
      })

      it('nests more than one level deep', () => {
        expect(mapRow({}, {'a.b.c': {value: 1}}, 1)).toEqual({a: {b: {c: 1}}})
      })
    })
  })

  describe('convertTable', () => {
    it('numbers rows from 1 in errors', () => {
      const table = parseCsv('Price\n1\nabc')

      expect(() => convertTable(table, {price: {column: 'Price', type: 'number'}})).toThrow('Row 2,')
    })

    it('lists all missing columns', () => {
      const table = parseCsv('Name\nShirt')
      const mapping: Mapping = {a: {column: 'A'}, n: {column: 'Name'}, t: {columns: ['T1', 'A']}}

      expect(() => convertTable(table, mapping)).toThrow('CSV is missing column(s): "A", "T1"')
    })
  })

  describe('getMappedColumns', () => {
    it('returns unique referenced columns', () => {
      expect(getMappedColumns({a: {column: 'A'}, b: {columns: ['A', 'B']}, c: {value: 1}})).toEqual(['A', 'B'])
    })
  })

  describe('assertColumnsExist', () => {
    it('passes when all columns exist', () => {
      expect(() => assertColumnsExist(['a', 'b'], ['a'])).not.toThrow()
    })
  })

  describe('buildFileNames', () => {
    it('uses the row number without a filename column', () => {
      expect(buildFileNames(parseCsv('a\n1\n2'))).toEqual(['1.json', '2.json'])
    })

    it('slugifies column values and falls back to the row number when empty', () => {
      const table = parseCsv('SKU\nAB 12/x\n\n../..\n"  "')

      expect(buildFileNames(table, 'SKU')).toEqual(['AB-12-x.json', '2.json', '3.json'])
    })

    it('rejects duplicate names case-insensitively', () => {
      expect(() => buildFileNames(parseCsv('SKU\nab\nAB'), 'SKU')).toThrow('Duplicate output file name "AB.json"')
    })

    it('rejects a missing filename column', () => {
      expect(() => buildFileNames(parseCsv('a\n1'), 'SKU')).toThrow('missing column(s): "SKU"')
    })
  })
})
