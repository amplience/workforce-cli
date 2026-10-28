import {describe, expect, it} from 'vitest'

import {assertColumnsExist, parseCsv} from './parse-csv.service.js'

describe('parse-csv', () => {
  describe('parseCsv', () => {
    it('parses headings and rows, handling BOM, quotes and blank lines', async () => {
      const table = await parseCsv('\uFEFFName,Notes\n"Smith, J","a ""quoted"" word"\n\nLee,\n')

      expect(table.headers).toEqual(['Name', 'Notes'])
      expect(table.rows).toEqual([
        {Name: ['Smith, J'], Notes: ['a "quoted" word']},
        {Name: ['Lee'], Notes: ['']},
      ])
    })

    it('skips rows where every field is empty', async () => {
      const table = await parseCsv('Name,Notes\nSmith,hello\n,\nLee,goodbye')

      expect(table.rows).toEqual([
        {Name: ['Smith'], Notes: ['hello']},
        {Name: ['Lee'], Notes: ['goodbye']},
      ])
    })

    it('collects repeated headings into one column', async () => {
      const table = await parseCsv('URL,Keyword,Keyword,Keyword\n/a,x,y,\n/b,,,z')

      expect(table.headers).toEqual(['URL', 'Keyword'])
      expect(table.rows).toEqual([
        {Keyword: ['x', 'y', ''], URL: ['/a']},
        {Keyword: ['', '', 'z'], URL: ['/b']},
      ])
    })

    it('rejects an empty file', async () => {
      await expect(parseCsv('')).rejects.toThrow('CSV is empty')
    })

    it('rejects empty headings', async () => {
      await expect(parseCsv('a,\n1,2')).rejects.toThrow('empty column name')
    })

    it('rejects rows with the wrong number of cells', async () => {
      await expect(parseCsv('a,b\n1')).rejects.toThrow('Could not parse CSV')
    })

    it('reports progress up to completion across chunks', async () => {
      const rows = Array.from({length: 20_000}, (_, index) => `row-${index},value`).join('\n')
      const fractions: number[] = []

      const table = await parseCsv(`a,b\n${rows}`, (fraction) => fractions.push(fraction))

      expect(table.rows).toHaveLength(20_000)
      expect(fractions.at(-1)).toBeCloseTo(1)
      expect(fractions).toEqual([...fractions].sort((a, b) => a - b))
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
