import {setImmediate as yieldToEventLoop} from 'node:timers/promises'

import type {
  CellType,
  ColumnMapping,
  ColumnsMapping,
  CsvRow,
  FieldMapping,
  MappedRecord,
  MappedValue,
  Mapping,
} from '../../../types/csv-to-json.js'
import type {CsvTable, ProgressCallback} from './parse-csv.service.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {assertColumnsExist} from './parse-csv.service.js'
import {getMappedColumns} from './parse-mapping.service.js'

const ROWS_PER_TICK = 500

type Scalar = boolean | number | string
type CellLocation = {column: string; rowNumber: number}

const TRUE_VALUES = new Set(['1', 'true', 'yes'])
const FALSE_VALUES = new Set(['0', 'false', 'no'])

const isBlank = (value: string | undefined): boolean => value === undefined || value.trim() === ''

const nonBlank = (values: string[]): string[] => values.filter((value) => !isBlank(value))

const orUndefinedIfEmpty = <T>(items: T[]): T[] | undefined => (items.length > 0 ? items : undefined)

const cellTypeOf = (field: ColumnMapping | ColumnsMapping): CellType => field.type ?? 'string'

function parseBoolean(raw: string): boolean | undefined {
  const normalised = raw.trim().toLowerCase()
  if (TRUE_VALUES.has(normalised)) return true
  if (FALSE_VALUES.has(normalised)) return false
  return undefined
}

function parseNumber(raw: string): number | undefined {
  if (isBlank(raw)) return undefined
  const number = Number(raw.trim())
  return Number.isFinite(number) ? number : undefined
}

function parseCell(raw: string, type: CellType): Scalar | undefined {
  switch (type) {
    case 'boolean': {
      return parseBoolean(raw)
    }

    case 'number': {
      return parseNumber(raw)
    }

    case 'string': {
      return raw
    }

    default: {
      return undefined
    }
  }
}

export function convertCell(raw: string, type: CellType, location: CellLocation): Scalar {
  const converted = parseCell(raw, type)

  if (converted === undefined) {
    throw new CsvConversionError(
      `Row ${location.rowNumber}, column "${location.column}": cannot convert "${raw}" to ${type}`,
    )
  }

  return converted
}

export function mapRow(row: CsvRow, mapping: Mapping, rowNumber: number): MappedRecord {
  const record: MappedRecord = {}

  for (const [key, field] of Object.entries(mapping)) {
    const value = mapField(row, field, rowNumber)
    if (value !== undefined) {
      setPath(record, key.split('.'), value)
    }
  }

  return record
}

export async function convertTable(
  table: CsvTable,
  mapping: Mapping,
  onProgress?: ProgressCallback,
): Promise<MappedRecord[]> {
  assertColumnsExist(table.headers, getMappedColumns(mapping))

  const records: MappedRecord[] = []
  for (const [index, row] of table.rows.entries()) {
    records.push(mapRow(row, mapping, index + 1))

    const converted = index + 1
    if (converted % ROWS_PER_TICK === 0) {
      onProgress?.(converted / table.rows.length)
      // eslint-disable-next-line no-await-in-loop -- yielding lets the spinner animate on large tables
      await yieldToEventLoop()
    }
  }

  return records
}

function setPath(record: MappedRecord, [head, ...rest]: string[], value: MappedValue): void {
  if (rest.length === 0) {
    record[head] = value
    return
  }

  if (!Object.hasOwn(record, head)) record[head] = {}
  setPath(record[head] as MappedRecord, rest, value)
}

function mapField(row: CsvRow, field: FieldMapping, rowNumber: number): MappedValue | undefined {
  if ('value' in field) return field.value
  if ('columns' in field) return mapColumns(row, field, rowNumber)
  return mapColumn(row, field, rowNumber)
}

function mapColumns(row: CsvRow, field: ColumnsMapping, rowNumber: number): MappedValue | undefined {
  const items = field.columns.flatMap((column) =>
    nonBlank(row[column] ?? []).map((cell) => convertCell(cell, cellTypeOf(field), {column, rowNumber})),
  )

  return orUndefinedIfEmpty(items)
}

function mapColumn(row: CsvRow, field: ColumnMapping, rowNumber: number): MappedValue | undefined {
  const cells = row[field.column] ?? []
  const isList = field.split !== undefined || cells.length > 1

  return isList ? mapListColumn(cells, field, rowNumber) : mapSingleColumn(cells[0], field, rowNumber)
}

function mapSingleColumn(cell: string | undefined, field: ColumnMapping, rowNumber: number): MappedValue | undefined {
  if (cell === undefined || isBlank(cell)) return field.default

  return convertCell(cell, cellTypeOf(field), {column: field.column, rowNumber})
}

function mapListColumn(cells: string[], field: ColumnMapping, rowNumber: number): MappedValue | undefined {
  const {split} = field

  const items = nonBlank(cells)
    .flatMap((cell) => (split === undefined ? [cell] : cell.split(split).map((item) => item.trim())))
    .filter((item) => !isBlank(item))
    .map((item) => convertCell(item, cellTypeOf(field), {column: field.column, rowNumber}))

  // The schema rejects `split` together with `default`, so `default` only applies to repeated columns
  return items.length > 0 ? items : field.default
}
