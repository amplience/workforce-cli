import {describe, expect, it} from 'vitest'

import {assertColumnsExist, parseCsv} from './parse-csv.service.js'

describe('parse-csv', () => {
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

  describe('assertColumnsExist', () => {
    it('passes when all columns exist', () => {
      expect(() => assertColumnsExist(['a', 'b'], ['a'])).not.toThrow()
    })

    it('lists every missing column', () => {
      expect(() => assertColumnsExist(['a'], ['b', 'a', 'c'])).toThrow('CSV is missing column(s): "b", "c"')
    })
  })
})
