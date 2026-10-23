import {parse} from 'csv-parse'
import {Readable} from 'node:stream'
import {setImmediate as yieldToEventLoop} from 'node:timers/promises'

import type {CsvRow} from '../../../types/csv-to-json.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'

const CHUNK_BYTES = 64 * 1024

export type CsvTable = {
  headers: string[]
  rows: CsvRow[]
}

/** Receives the completed fraction (0 to 1). */
export type ProgressCallback = (fraction: number) => void

export async function parseCsv(contents: string, onProgress?: ProgressCallback): Promise<CsvTable> {
  const records = await readRecords(contents, onProgress)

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

// Yielding between chunks lets the spinner animate while a large file is parsed.
async function* chunkBuffer(buffer: Buffer): AsyncGenerator<Buffer> {
  for (let offset = 0; offset < buffer.length; offset += CHUNK_BYTES) {
    yield buffer.subarray(offset, offset + CHUNK_BYTES)
    // eslint-disable-next-line no-await-in-loop -- sequential by design
    await yieldToEventLoop()
  }
}

async function readRecords(contents: string, onProgress?: ProgressCallback): Promise<string[][]> {
  const buffer = Buffer.from(contents)
  const parser = Readable.from(chunkBuffer(buffer)).pipe(
    // eslint-disable-next-line camelcase -- csv-parse option names
    parse({bom: true, delimiter: ',', info: true, skip_empty_lines: true, skip_records_with_empty_values: true}),
  )

  try {
    const records: string[][] = []
    for await (const {info, record} of parser) {
      records.push(record)
      onProgress?.(info.bytes / buffer.length)
    }

    return records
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
