import {CsvConversionError} from '../../../lib/csv-conversion-error.js'
import {assertColumnsExist, type CsvTable} from './parse-csv.service.js'

export function buildFileNames(table: CsvTable, filenameColumn?: string): string[] {
  if (filenameColumn !== undefined) {
    assertColumnsExist(table.headers, [filenameColumn])
  }

  const names = table.rows.map((row, index) => {
    const slug = filenameColumn === undefined ? '' : slugify(row[filenameColumn]?.[0] ?? '')
    return `${slug === '' ? index + 1 : slug}.json`
  })

  assertUniqueFileNames(names)

  return names
}

function assertUniqueFileNames(names: string[]): void {
  const seen = new Set<string>()

  for (const name of names) {
    const normalised = name.toLowerCase()
    if (seen.has(normalised)) {
      throw new CsvConversionError(`Duplicate output file name "${name}"; values in the filename column must be unique`)
    }

    seen.add(normalised)
  }
}

function slugify(value: string): string {
  return value
    .trim()
    .replaceAll(/[^\w.-]+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/-+$/, '')
}
