import {describe, expect, it} from 'vitest'

import type {Mapping} from '../../../types/csv-to-json.js'

import {convertRecords} from './convert-records.service.js'

describe('convertRecords', () => {
  it('writes headings in mapping order and one row per record', () => {
    const mapping: Mapping = {name: {column: 'Name'}, sku: {column: 'SKU'}}

    expect(convertRecords([{name: 'Shirt', sku: 'A1'}, {sku: 'B2'}], mapping)).toEqual([
      ['Name', 'SKU'],
      ['Shirt', 'A1'],
      ['', 'B2'],
    ])
  })

  it('writes only headings when there are no records', () => {
    expect(convertRecords([], {sku: {column: 'SKU'}, tags: {column: 'Tag'}})).toEqual([['SKU', 'Tag']])
  })

  it('reads nested paths and treats a broken path as missing', () => {
    const mapping: Mapping = {'seo.title': {column: 'Title'}}

    expect(convertRecords([{seo: {title: 'Hi'}}, {seo: 'text'}, {}], mapping)).toEqual([
      ['Title'],
      ['Hi'],
      [''],
      [''],
    ])
  })

  it('does not read inherited properties', () => {
    expect(convertRecords([{}], {'constructor.name': {column: 'X'}})).toEqual([['X'], ['']])
  })

  it('reads own properties named like prototype keys without touching the prototype', () => {
    const record = JSON.parse('{"__proto__": {"x": "own"}}')

    expect(convertRecords([record, {}], {'__proto__.x': {column: 'X'}, 'toString': {column: 'T'}})).toEqual([
      ['X', 'T'],
      ['own', ''],
      ['', ''],
    ])
    expect(({} as Record<string, unknown>).x).toBeUndefined()
  })

  it('ignores value mappings', () => {
    expect(convertRecords([{a: '1'}], {a: {column: 'A'}, channel: {value: 'web'}})).toEqual([['A'], ['1']])
  })

  describe('types', () => {
    const mapping: Mapping = {
      flag: {column: 'Flag', type: 'boolean'},
      num: {column: 'Num', type: 'number'},
      text: {column: 'Text'},
    }

    it('writes booleans and numbers as text, and stringifies untyped scalars', () => {
      expect(
        convertRecords(
          [
            {flag: true, num: 1.5, text: 7},
            {flag: 'yes', num: '2'},
          ],
          mapping,
        ),
      ).toEqual([
        ['Flag', 'Num', 'Text'],
        ['true', '1.5', '7'],
        ['true', '2', ''],
      ])
    })

    it('fails with the row and column when a value does not match its type', () => {
      expect(() => convertRecords([{num: 1}, {num: 'free'}], mapping)).toThrow(
        'Row 2, column "Num": cannot convert "free" to number',
      )
    })

    it('fails when a value is an object or array where a single value is expected', () => {
      expect(() => convertRecords([{text: {a: 1}}], mapping)).toThrow(
        'Row 1, column "Text": "text" must be a single string but found an object',
      )
      expect(() => convertRecords([{text: [[1]]}], mapping)).toThrow('found an array')
    })
  })

  describe('defaults', () => {
    const mapping: Mapping = {inStock: {column: 'Stock', default: false, type: 'boolean'}}

    it('writes the default for missing, null and empty-array values', () => {
      expect(convertRecords([{}, {inStock: null}, {inStock: []}, {inStock: true}], mapping)).toEqual([
        ['Stock'],
        ['false'],
        ['false'],
        ['false'],
        ['true'],
      ])
    })
  })

  describe('split', () => {
    const mapping: Mapping = {images: {column: 'Images', split: '|'}}

    it('joins arrays into one delimited cell', () => {
      expect(convertRecords([{images: ['a.png', 'b.png']}, {images: 'c.png'}, {images: []}], mapping)).toEqual([
        ['Images'],
        ['a.png|b.png'],
        ['c.png'],
        [''],
      ])
    })

    it('fails when an item contains the delimiter', () => {
      expect(() => convertRecords([{images: ['a|b']}], mapping)).toThrow(
        'Row 1, column "Images": value "a|b" contains the split delimiter "|"',
      )
    })
  })

  describe('repeated headings', () => {
    const mapping: Mapping = {keywords: {column: 'Keyword'}, name: {column: 'Name'}}

    it('repeats the heading to fit the longest array and pads shorter rows', () => {
      expect(
        convertRecords(
          [
            {keywords: ['a', 'b', 'c'], name: 'X'},
            {keywords: ['d'], name: 'Y'},
          ],
          mapping,
        ),
      ).toEqual([
        ['Keyword', 'Keyword', 'Keyword', 'Name'],
        ['a', 'b', 'c', 'X'],
        ['d', '', '', 'Y'],
      ])
    })
  })

  describe('columns', () => {
    const mapping: Mapping = {tags: {columns: ['Tag_1', 'Tag_2', 'Tag_3']}}

    it('spreads items across the columns and pads the rest', () => {
      expect(convertRecords([{tags: ['a', 'b']}, {tags: 'c'}, {}], mapping)).toEqual([
        ['Tag_1', 'Tag_2', 'Tag_3'],
        ['a', 'b', ''],
        ['c', '', ''],
        ['', '', ''],
      ])
    })

    it('applies the type to every item', () => {
      expect(() => convertRecords([{tags: [1, 'x']}], {tags: {columns: ['A', 'B'], type: 'number'}})).toThrow(
        'Row 1, column "B": cannot convert "x" to number',
      )
    })

    it('keeps null items in position as empty cells', () => {
      expect(convertRecords([{tags: [null, 'b', 'c']}, {tags: ['a', null, 'c']}, {tags: ['a', null]}], mapping)).toEqual([
        ['Tag_1', 'Tag_2', 'Tag_3'],
        ['', 'b', 'c'],
        ['a', '', 'c'],
        ['a', '', ''],
      ])
    })

    it('counts null items towards the number of columns', () => {
      expect(() => convertRecords([{tags: [null, null, 'c', null]}], mapping)).toThrow(
        'Row 1: "tags" has 4 items but only 3 columns are mapped',
      )
    })

    it('fails when there are more items than columns', () => {
      expect(() => convertRecords([{tags: ['a', 'b', 'c', 'd']}], mapping)).toThrow(
        'Row 1: "tags" has 4 items but only 3 columns are mapped',
      )
    })
  })

  describe('mapping validation', () => {
    it.each([
      ['only value mappings', {a: {value: 1}}, 'no "column" or "columns" entries'],
      ['a column mapped by two keys', {a: {column: 'X'}, b: {columns: ['Y', 'X']}}, '"a" and "b" both write to it'],
      ['a column listed twice', {a: {columns: ['X', 'X']}}, '"a" lists it more than once'],
    ] as Array<[string, Mapping, string]>)('rejects %s', (_label, mapping, message) => {
      expect(() => convertRecords([], mapping)).toThrow(message)
    })
  })
})
