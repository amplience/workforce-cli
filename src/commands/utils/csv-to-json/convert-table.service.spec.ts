import {describe, expect, it} from 'vitest'

import type {Mapping} from '../../../types/csv-to-json.js'

import {convertCell, convertTable, mapRow} from './convert-table.service.js'
import {parseCsv} from './parse-csv.service.js'

const location = {column: 'Price', rowNumber: 3}

const toRow = (cells: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(cells).map(([column, cell]) => [column, [cell]]))

describe('convert-table', () => {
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
    it('numbers rows from 1 in errors', async () => {
      const table = await parseCsv('Price\n1\nabc')

      await expect(convertTable(table, {price: {column: 'Price', type: 'number'}})).rejects.toThrow('Row 2,')
    })

    it('lists all missing columns', async () => {
      const table = await parseCsv('Name\nShirt')
      const mapping: Mapping = {a: {column: 'A'}, n: {column: 'Name'}, t: {columns: ['T1', 'A']}}

      await expect(convertTable(table, mapping)).rejects.toThrow('CSV is missing column(s): "A", "T1"')
    })

    it('reports progress as rows are converted', async () => {
      const rows = Array.from({length: 1000}, (_, index) => `item-${index}`).join('\n')
      const table = await parseCsv(`Name\n${rows}`)
      const fractions: number[] = []

      const records = await convertTable(table, {name: {column: 'Name'}}, (fraction) => fractions.push(fraction))

      expect(records).toHaveLength(1000)
      expect(fractions).toEqual([0.5, 1])
    })
  })
})
