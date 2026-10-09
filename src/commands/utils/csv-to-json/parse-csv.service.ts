import {parse} from 'csv-parse/sync'

import type {CsvRow} from '../../../types/csv-to-json.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'

export type CsvTable = {
  headers: string[]
  rows: CsvRow[]
}

export function parseCsv(contents: string): CsvTable {
  const records = readRecords(contents)

  if (records.length === 0) {
    throw new CsvConversionError('CSV is empty; a heading row is required')
  }

  const [headerRow, ...dataRows] = records
  const headers = headerRow.map((header) => header.trim())

  if (headers.includes('')) {
    throw new CsvConversionError('CSV heading row contains an empty column name')
  }

  const uniqueHeaders = [...new Set(headers)]

  return {headers: uniqueHeaders, rows: dataRows.map((cells) => toRow(cells, headers, uniqueHeaders))}
}

export function assertColumnsExist(headers: string[], required: string[]): void {
  const missing = required.filter((column) => !headers.includes(column))
  if (missing.length > 0) {
    throw new CsvConversionError(`CSV is missing column(s): ${missing.map((column) => `"${column}"`).join(', ')}`)
  }
}

function readRecords(contents: string): string[][] {
  try {
    // eslint-disable-next-line camelcase -- csv-parse option name
    return parse(contents, {bom: true, delimiter: ',', skip_empty_lines: true})
  } catch (error) {
    throw new CsvConversionError(`Could not parse CSV: ${error instanceof Error ? error.message : String(error)}`)
  }
}

// Repeated headings collect all of their cells, in column order.
function toRow(cells: string[], headers: string[], uniqueHeaders: string[]): CsvRow {
  return Object.fromEntries(
    uniqueHeaders.map((unique) => [unique, cells.filter((_cell, index) => headers[index] === unique)]),
  )
}
