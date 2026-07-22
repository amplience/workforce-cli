/**
 * Parse the contents of an import file into typed entries. The file may be
 * either a JSON array of objects or newline-delimited JSON (`.jsonl`) with one
 * object per line. The per-entry validation is supplied by `toEntry`, which
 * receives each parsed value and a `location` string (e.g. `Item 1` or
 * `Line 3`) to use in its error messages.
 */
export function parseImportFile<T>(
  contents: string,
  toEntry: (parsed: unknown, location: string) => T,
  options: {arrayTypeError: string},
): T[] {
  const trimmed = contents.trim()

  // A leading `[` indicates a JSON array; anything else is treated as NDJSON.
  if (trimmed.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error('File is not valid JSON')
    }

    if (!Array.isArray(parsed)) {
      throw new TypeError(options.arrayTypeError)
    }

    return parsed.map((entry, index) => toEntry(entry, `Item ${index + 1}`))
  }

  const lines = trimmed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  return lines.map((line, index) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      throw new Error(`Line ${index + 1} is not valid JSON`)
    }

    return toEntry(parsed, `Line ${index + 1}`)
  })
}
