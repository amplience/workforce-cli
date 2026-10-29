import type {CellType, ColumnMapping, ColumnsMapping, Mapping} from '../../../types/csv-to-json.js'
import type {JsonRecord} from '../../../types/json-to-csv.js'
import type {ExportField} from './export-mapping.service.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {convertCell} from '../csv-to-json/convert-table.service.js'
import {getExportFields} from './export-mapping.service.js'

type Scalar = boolean | number | string
type CellContext = {column: string; key: string; rowNumber: number}

const isScalar = (value: unknown): value is Scalar =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isMissing = (value: unknown): value is null | undefined => value === undefined || value === null

const cellTypeOf = (field: ExportField['field']): CellType => field.type ?? 'string'

function getPath(record: JsonRecord, segments: string[]): unknown {
  let current: unknown = record

  for (const segment of segments) {
    if (!isRecord(current)) return undefined
    current = Object.getOwnPropertyDescriptor(current, segment)?.value
  }

  return current
}

function describeKind(value: unknown): string {
  return Array.isArray(value) ? 'an array' : 'an object'
}

function toCell(item: unknown, type: CellType, context: CellContext): string {
  if (!isScalar(item)) {
    throw new CsvConversionError(
      `Row ${context.rowNumber}, column "${context.column}": "${context.key}" must be a single ${type} but found ${describeKind(item)}`,
    )
  }

  return String(convertCell(String(item), type, context))
}

function toRawItems(value: unknown): unknown[] {
  if (isMissing(value)) return []
  return Array.isArray(value) ? value : [value]
}

function toItems(value: unknown): unknown[] {
  return toRawItems(value).filter((item) => !isMissing(item))
}

function columnsCells(field: ColumnsMapping, key: string, rawItems: unknown[], rowNumber: number): string[] {
  if (rawItems.length > field.columns.length) {
    throw new CsvConversionError(
      `Row ${rowNumber}: "${key}" has ${rawItems.length} items but only ${field.columns.length} columns are mapped`,
    )
  }

  return rawItems.map((item, index) =>
    isMissing(item) ? '' : toCell(item, cellTypeOf(field), {column: field.columns[index], key, rowNumber}),
  )
}

function listCells(field: ColumnMapping, key: string, items: unknown[], rowNumber: number): string[] {
  const cells = items.map((item) => toCell(item, cellTypeOf(field), {column: field.column, key, rowNumber}))
  if (field.split === undefined) return cells

  const clashing = cells.find((cell) => cell.includes(field.split as string))
  if (clashing !== undefined) {
    throw new CsvConversionError(
      `Row ${rowNumber}, column "${field.column}": value "${clashing}" contains the split delimiter "${field.split}"`,
    )
  }

  return cells.length > 0 ? [cells.join(field.split)] : []
}

function mapFieldToCells({field, key}: ExportField, record: JsonRecord, rowNumber: number): string[] {
  const value = getPath(record, key.split('.'))

  if ('columns' in field) return columnsCells(field, key, toRawItems(value), rowNumber)

  const items = toItems(value)

  if (items.length === 0) {
    return field.default === undefined ? [] : [String(field.default)]
  }

  if (field.split === undefined && items.length === 1) {
    return [toCell(items[0], cellTypeOf(field), {column: field.column, key, rowNumber})]
  }

  return listCells(field, key, items, rowNumber)
}

function widthOf({field}: ExportField, cellsPerRecord: string[][]): number {
  if ('columns' in field) return field.columns.length
  let width = 1
  for (const cells of cellsPerRecord) {
    width = Math.max(width, cells.length)
  }

  return width
}

function headingsOf({field}: ExportField, width: number): string[] {
  return 'columns' in field ? field.columns : Array.from({length: width}, () => field.column)
}

function padTo(cells: string[], width: number): string[] {
  return [...cells, ...Array.from({length: width - cells.length}, () => '')]
}

export function convertRecords(records: JsonRecord[], mapping: Mapping): string[][] {
  const fields = getExportFields(mapping)

  const cellsByField = fields.map((field) => records.map((record, index) => mapFieldToCells(field, record, index + 1)))
  const widths = fields.map((field, index) => widthOf(field, cellsByField[index]))

  const headers = fields.flatMap((field, index) => headingsOf(field, widths[index]))
  const rows = records.map((_record, recordIndex) =>
    cellsByField.flatMap((cells, fieldIndex) => padTo(cells[recordIndex], widths[fieldIndex])),
  )

  return [headers, ...rows]
}
