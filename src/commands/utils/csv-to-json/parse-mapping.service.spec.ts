import {describe, expect, it} from 'vitest'

import {getMappedColumns, parseMapping} from './parse-mapping.service.js'

describe('parse-mapping', () => {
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

  describe('getMappedColumns', () => {
    it('returns unique referenced columns', () => {
      expect(getMappedColumns({a: {column: 'A'}, b: {columns: ['A', 'B']}, c: {value: 1}})).toEqual(['A', 'B'])
    })
  })
})
