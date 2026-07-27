import {parseImportFile} from '../../../lib/import/parse-import-file.js'

export type ImportTone = {
  description: string
  label: string
}

export type ImportAction = 'created' | 'failed' | 'skipped' | 'updated'

export type ImportResult = {
  action: ImportAction
  error?: string
  tone: ImportTone
}

export type ImportSummary = {
  created: number
  failed: number
  results: ImportResult[]
  skipped: number
  total: number
  updated: number
}

/**
 * Parse the contents of an import file into tone objects. The file may be either
 * a JSON array of tone objects or newline-delimited JSON (`.jsonl`) with one
 * tone object per line. Each tone must contain string `label` and `description`
 * properties. Any `id` property is ignored: tones are matched by `label` on
 * import because ids are not stable across hubs.
 */
export function parseTones(contents: string): ImportTone[] {
  return parseImportFile(contents, toTone, {arrayTypeError: 'File must contain a JSON array of tones'})
}

/**
 * Validate a parsed value as a tone object and normalise it into an
 * `ImportTone`. `location` describes where the value came from (e.g. a line or
 * array index) and is used in error messages.
 */
function toTone(parsed: unknown, location: string): ImportTone {
  const data = parsed as {description?: unknown; label?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string') {
    throw new TypeError(`${location} must contain "label" and "description" string properties`)
  }

  return {description: data.description, label: data.label}
}
