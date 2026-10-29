import type {ColumnMapping, ColumnsMapping, Mapping} from '../../../types/csv-to-json.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'

export type ExportField = {field: ColumnMapping | ColumnsMapping; key: string}

const columnsOf = (field: ColumnMapping | ColumnsMapping): string[] =>
  'columns' in field ? field.columns : [field.column]

export function getExportFields(mapping: Mapping): ExportField[] {
  const fields = Object.entries(mapping).flatMap(([key, field]) => ('value' in field ? [] : [{field, key}]))

  if (fields.length === 0) {
    throw new CsvConversionError('Mapping has no "column" or "columns" entries to write to the CSV')
  }

  assertColumnsAreUnique(fields)

  return fields
}

function assertColumnsAreUnique(fields: ExportField[]): void {
  const keyByColumn = new Map<string, string>()

  for (const {field, key} of fields) {
    for (const column of columnsOf(field)) {
      const owner = keyByColumn.get(column)
      if (owner !== undefined) {
        const detail = owner === key ? `"${key}" lists it more than once` : `"${owner}" and "${key}" both write to it`
        throw new CsvConversionError(`Column "${column}" is mapped more than once: ${detail}`)
      }

      keyByColumn.set(column, key)
    }
  }
}
