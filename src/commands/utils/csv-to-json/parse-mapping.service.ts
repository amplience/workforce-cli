import type {FieldMapping, Mapping} from '../../../types/csv-to-json.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {columnMappingSchema, columnsMappingSchema, valueMappingSchema} from '../../../types/csv-to-json.js'

const SOURCE_SCHEMAS = {
  column: columnMappingSchema,
  columns: columnsMappingSchema,
  value: valueMappingSchema,
} as const
const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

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

export function getMappedColumns(mapping: Mapping): string[] {
  const columns = Object.values(mapping).flatMap((field) => {
    if ('column' in field) return [field.column]
    if ('columns' in field) return field.columns
    return []
  })

  return [...new Set(columns)]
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
