import {parse} from 'csv-parse/sync'

import type {CellType, CsvRow, FieldMapping, MappedRecord, MappedValue, Mapping} from '../../../types/csv-to-json.js'

import {columnMappingSchema, columnsMappingSchema, valueMappingSchema} from '../../../types/csv-to-json.js'

export class CsvConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CsvConversionError'
  }
}

export type CsvTable = {
  headers: string[]
  rows: CsvRow[]
}

const SOURCE_SCHEMAS = {
  column: columnMappingSchema,
  columns: columnsMappingSchema,
  value: valueMappingSchema,
} as const
const TRUE_VALUES = new Set(['1', 'true', 'yes'])
const FALSE_VALUES = new Set(['0', 'false', 'no'])
const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

const isBlank = (value: string | undefined): boolean => value === undefined || value.trim() === ''

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseMapping(raw: string): Mapping {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new CsvConversionError('Mapping file is not valid JSON')
  }

  if (!isPlainObject(parsed) || Object.keys(parsed).length === 0) {
    throw new CsvConversionError('Mapping must be a non-empty JSON object of output keys to field mappings')
  }

  const mapping: Mapping = {}

  for (const [key, field] of Object.entries(parsed)) {
    assertValidKeyPath(key)
    mapping[key] = parseFieldMapping(key, field)
  }

  assertNoPathConflicts(Object.keys(mapping))

  return mapping
}

function assertValidKeyPath(key: string): void {
  const segments = key.split('.')

  if (segments.some((segment) => segment.trim() === '')) {
    throw new CsvConversionError(`Mapping "${key}" has an empty path segment`)
  }

  const forbidden = segments.find((segment) => FORBIDDEN_PATH_SEGMENTS.has(segment))
  if (forbidden !== undefined) {
    throw new CsvConversionError(`Mapping "${key}" cannot use "${forbidden}" as a path segment`)
  }
}

function assertNoPathConflicts(keys: string[]): void {
  for (const key of keys) {
    const parent = keys.find((other) => key.startsWith(`${other}.`))
    if (parent !== undefined) {
      throw new CsvConversionError(`Mapping "${key}" conflicts with "${parent}", which is already a value`)
    }
  }
}

function parseFieldMapping(key: string, field: unknown): FieldMapping {
  if (!isPlainObject(field)) {
    throw new CsvConversionError(`Mapping "${key}" must be an object`)
  }

  const sources = (Object.keys(SOURCE_SCHEMAS) as Array<keyof typeof SOURCE_SCHEMAS>).filter(
    (source) => source in field,
  )
  if (sources.length !== 1) {
    throw new CsvConversionError(`Mapping "${key}" must have exactly one of "column", "columns" or "value"`)
  }

  const result = SOURCE_SCHEMAS[sources[0]].safeParse(field)
  if (!result.success) {
    throw new CsvConversionError(`Mapping "${key}" ${result.error.issues[0].message}`)
  }

  return result.data
}

export function parseCsv(contents: string): CsvTable {
  let records: string[][]
  try {
    // eslint-disable-next-line camelcase -- csv-parse option name
    records = parse(contents, {bom: true, delimiter: ',', skip_empty_lines: true})
  } catch (error) {
    throw new CsvConversionError(`Could not parse CSV: ${error instanceof Error ? error.message : String(error)}`)
  }

  if (records.length === 0) {
    throw new CsvConversionError('CSV is empty; a heading row is required')
  }

  const [headerRow, ...dataRows] = records
  const headers = headerRow.map((header) => header.trim())

  if (headers.includes('')) {
    throw new CsvConversionError('CSV heading row contains an empty column name')
  }

  const uniqueHeaders = [...new Set(headers)]
  const rows = dataRows.map((cells) =>
    Object.fromEntries(
      uniqueHeaders.map((unique) => [unique, cells.filter((_cell, index) => headers[index] === unique)]),
    ),
  )

  return {headers: uniqueHeaders, rows}
}

export function getMappedColumns(mapping: Mapping): string[] {
  const columns = Object.values(mapping).flatMap((field) => {
    if ('column' in field) return [field.column]
    if ('columns' in field) return field.columns
    return []
  })

  return [...new Set(columns)]
}

export function assertColumnsExist(headers: string[], required: string[]): void {
  const missing = required.filter((column) => !headers.includes(column))
  if (missing.length > 0) {
    throw new CsvConversionError(`CSV is missing column(s): ${missing.map((column) => `"${column}"`).join(', ')}`)
  }
}

export function convertCell(
  raw: string,
  type: CellType,
  location: {column: string; rowNumber: number},
): boolean | number | string {
  const fail = (): never => {
    throw new CsvConversionError(
      `Row ${location.rowNumber}, column "${location.column}": cannot convert "${raw}" to ${type}`,
    )
  }

  if (type === 'string') {
    return raw
  }

  const normalised = raw.trim().toLowerCase()

  if (type === 'number') {
    const number = Number(normalised)
    return normalised === '' || !Number.isFinite(number) ? fail() : number
  }

  if (TRUE_VALUES.has(normalised)) return true
  if (FALSE_VALUES.has(normalised)) return false
  return fail()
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

function setPath(record: MappedRecord, [head, ...rest]: string[], value: MappedValue): void {
  if (rest.length === 0) {
    record[head] = value
    return
  }

  record[head] ??= {}
  setPath(record[head] as MappedRecord, rest, value)
}

function mapField(row: CsvRow, field: FieldMapping, rowNumber: number): MappedValue | undefined {
  if ('value' in field) {
    return field.value
  }

  const type = field.type ?? 'string'

  if ('columns' in field) {
    const items = field.columns.flatMap((column) =>
      (row[column] ?? []).filter((cell) => !isBlank(cell)).map((cell) => convertCell(cell, type, {column, rowNumber})),
    )
    return items.length > 0 ? items : undefined
  }

  const cells = row[field.column] ?? []
  const {split} = field

  if (split !== undefined || cells.length > 1) {
    const items = cells
      .filter((cell) => !isBlank(cell))
      .flatMap((cell) => (split === undefined ? [cell] : cell.split(split).map((item) => item.trim())))
      .filter((item) => !isBlank(item))
      .map((item) => convertCell(item, type, {column: field.column, rowNumber}))
    if (items.length > 0) return items
    return split === undefined ? field.default : undefined
  }

  const [raw] = cells
  return isBlank(raw) ? field.default : convertCell(raw, type, {column: field.column, rowNumber})
}

export function convertTable(table: CsvTable, mapping: Mapping): MappedRecord[] {
  assertColumnsExist(table.headers, getMappedColumns(mapping))
  return table.rows.map((row, index) => mapRow(row, mapping, index + 1))
}

export function buildFileNames(table: CsvTable, filenameColumn?: string): string[] {
  if (filenameColumn !== undefined) {
    assertColumnsExist(table.headers, [filenameColumn])
  }

  const names = table.rows.map((row, index) => {
    const slug = filenameColumn === undefined ? '' : slugify(row[filenameColumn]?.[0] ?? '')
    return `${slug === '' ? index + 1 : slug}.json`
  })

  const seen = new Set<string>()
  for (const name of names) {
    const normalised = name.toLowerCase()
    if (seen.has(normalised)) {
      throw new CsvConversionError(`Duplicate output file name "${name}"; values in the filename column must be unique`)
    }

    seen.add(normalised)
  }

  return names
}

function slugify(value: string): string {
  return value
    .trim()
    .replaceAll(/[^\w.-]+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/-+$/, '')
}
