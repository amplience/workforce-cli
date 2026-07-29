export type ExportFormat = 'json' | 'ndjson'

/**
 * Serialise a list of items for export. `json` produces a single pretty-printed
 * JSON array; `ndjson` (the default export format) produces newline-delimited
 * JSON with one item per line, which streams well and can be processed
 * line-by-line for large datasets.
 */
export function formatExport(items: unknown[], format: ExportFormat): string {
  if (format === 'json') {
    return JSON.stringify(items, null, 2)
  }

  return items.map((item) => JSON.stringify(item)).join('\n')
}
