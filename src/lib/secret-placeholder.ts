const PLACEHOLDER_PREFIX = 'WORKFORCE_CLI'

// Percent-encode rather than backslash-escape: a literal `\:` is not a valid JSON escape
// sequence, so writing one directly into exported JSON would produce an unparsable file.
// Encode `%` first so a literal `%3A` in a label can't be mistaken for an encoded colon once
// the real colons are encoded below.
function escapeSegment(segment: string): string {
  return segment.replaceAll('%', '%25').replaceAll(':', '%3A')
}

/**
 * Builds a `{{WORKFORCE_CLI:<entity>:<segment>:...}}` secret placeholder. Every segment
 * (typically labels, which are free-form and may contain `:`) is escaped so it cannot be
 * confused with the `:` delimiter between segments, keeping placeholders for different
 * entities unambiguous even when labels collide on substrings.
 */
export function buildSecretPlaceholder(entity: string, ...segments: string[]): string {
  return `{{${[PLACEHOLDER_PREFIX, entity, ...segments.map((segment) => escapeSegment(segment))].join(':')}}}`
}

/**
 * Whether a value is still a `{{WORKFORCE_CLI:...}}` export placeholder, optionally scoped to
 * a specific entity (e.g. `WEBHOOKS`).
 */
export function isSecretPlaceholder(value: string, entity?: string): boolean {
  const prefix = entity ? `{{${PLACEHOLDER_PREFIX}:${entity}:` : `{{${PLACEHOLDER_PREFIX}:`
  return value.startsWith(prefix) && value.endsWith('}}')
}

const PLACEHOLDER_PATTERN = new RegExp(String.raw`\{\{${PLACEHOLDER_PREFIX}:(?:[^}]|\}(?!\}))*\}\}`, 'g')

/** Find every distinct `{{WORKFORCE_CLI:...}}` placeholder still present in a blob of text. */
export function findSecretPlaceholders(contents: string): Set<string> {
  return new Set(contents.match(PLACEHOLDER_PATTERN) ?? [])
}
