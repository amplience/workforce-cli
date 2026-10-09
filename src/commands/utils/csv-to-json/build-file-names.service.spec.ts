import {describe, expect, it} from 'vitest'

import {buildFileNames} from './build-file-names.service.js'
import {parseCsv} from './parse-csv.service.js'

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
