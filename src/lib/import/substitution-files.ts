/** One `{from, to}` find/replace mapping read from a mapping file (`--secrets-file` or `--substitutions-file`). */
export type Mapping = {from: string; to: string}

/**
 * Parse a mapping file's contents: `{"<key>": [{"from": "...", "to": "..."}]}`. `fileLabel` names
 * the file in error messages (e.g. `"Secrets"` or `"Substitutions"`).
 */
export function parseMappingFile(contents: string, key: string, fileLabel: string): Mapping[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(contents)
  } catch {
    throw new Error(`${fileLabel} file is not valid JSON`)
  }

  const entries = (parsed ?? {}) as Record<string, unknown>
  const list = entries[key]
  if (!Array.isArray(list)) {
    throw new TypeError(`${fileLabel} file must contain a "${key}" array`)
  }

  return list.map((entry, index) => {
    const {from, to} = (entry ?? {}) as {from?: unknown; to?: unknown}
    if (typeof from !== 'string' || typeof to !== 'string') {
      throw new TypeError(`${fileLabel} file entry ${index + 1} must have "from" and "to" string properties`)
    }

    if (from === '') {
      throw new TypeError(`${fileLabel} file entry ${index + 1} must have a non-empty "from" property`)
    }

    return {from, to}
  })
}

/** Parse a `--secrets-file`'s contents: `{"secrets": [{"from": "...", "to": "..."}]}`. */
export function parseSecretsFile(contents: string): Mapping[] {
  return parseMappingFile(contents, 'secrets', 'Secrets')
}

/** Parse a `--substitutions-file`'s contents: `{"substitutions": [{"from": "...", "to": "..."}]}`. */
export function parseSubstitutionsFile(contents: string): Mapping[] {
  return parseMappingFile(contents, 'substitutions', 'Substitutions')
}

/** The number of non-overlapping occurrences of `needle` in `text`. */
function countOccurrences(text: string, needle: string): number {
  let count = 0
  let index = text.indexOf(needle)
  while (index !== -1) {
    count += 1
    index = text.indexOf(needle, index + needle.length)
  }

  return count
}

/**
 * Replace every occurrence of each mapping's `from` with its `to` across raw import file
 * contents. A `from` matched more than once (before its own replacement is applied) is reported
 * in `multiple`, since a literal string match affecting several places in the data may be
 * unintentional.
 */
export function applyMappings(
  contents: string,
  mappings: Mapping[],
): {multiple: Set<string>; replaced: Set<string>; result: string} {
  const multiple: Set<string> = new Set()
  const replaced: Set<string> = new Set()
  let result = contents
  for (const {from, to} of mappings) {
    if (countOccurrences(result, from) > 1) multiple.add(from)

    const next = result.replaceAll(from, to)
    if (next !== result) replaced.add(from)
    result = next
  }

  return {multiple, replaced, result}
}

export type MappingApplyResult = {
  multiple: Set<string>
  replaced: Set<string>
  result: string
  unresolved: Set<string>
  unused: Set<string>
}

/**
 * Apply mappings, then collect what was replaced, what is still present, and what never matched.
 * `findUnresolved` determines "still present": pass `findSecretPlaceholders` for secrets or a
 * closure over `findRemainingMappings` for substitutions.
 */
export function applyAndReport(
  contents: string,
  mappings: Mapping[],
  findUnresolved: (result: string, mappings: Mapping[]) => Set<string>,
): MappingApplyResult {
  const {multiple, replaced, result} = applyMappings(contents, mappings)
  const unresolved = findUnresolved(result, mappings)
  const unused = findUnusedMappings(replaced, mappings)
  return {multiple, replaced, result, unresolved, unused}
}

/**
 * The distinct `from` values still present in `contents` after replacement — a substitution whose
 * `to` reintroduces its `from` (e.g. from `"a"` to `"ab"`) leaves the `from` matchable again.
 */
export function findRemainingMappings(contents: string, mappings: Mapping[]): Set<string> {
  return new Set(mappings.filter(({from}) => contents.includes(from)).map(({from}) => from))
}

/** The distinct `from` values that never matched anything (absent from `replaced`). */
export function findUnusedMappings(replaced: Set<string>, mappings: Mapping[]): Set<string> {
  const applied = new Set(replaced)
  return new Set(mappings.filter(({from}) => !applied.has(from)).map(({from}) => from))
}
