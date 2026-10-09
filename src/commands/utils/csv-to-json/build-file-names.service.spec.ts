import {describe, expect, it} from 'vitest'

import {buildFileNames} from './build-file-names.service.js'
import {parseCsv} from './parse-csv.service.js'

describe('buildFileNames', () => {
  it('uses the row number without a filename column', async () => {
    expect(buildFileNames(await parseCsv('a\n1\n2'))).toEqual(['1.json', '2.json'])
  })

  it('slugifies column values and falls back to the row number when empty', async () => {
    const table = await parseCsv('SKU\nAB 12/x\n\n../..\n"  "')

    expect(buildFileNames(table, 'SKU')).toEqual(['AB-12-x.json', '2.json', '3.json'])
  })

  it('rejects duplicate names case-insensitively', async () => {
    const table = await parseCsv('SKU\nab\nAB')

    expect(() => buildFileNames(table, 'SKU')).toThrow('Duplicate output file name "AB.json"')
  })

  it('rejects a missing filename column', async () => {
    const table = await parseCsv('a\n1')

    expect(() => buildFileNames(table, 'SKU')).toThrow('missing column(s): "SKU"')
  })
})
