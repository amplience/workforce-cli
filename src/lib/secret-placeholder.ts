const PLACEHOLDER_PREFIX = 'WORKFORCE_CLI'

// Built from a char code, not a literal, so the escape sequences below aren't string literals
// that `unicorn/prefer-string-raw` would flag (a lone backslash can't be written as a raw string).
const BACKSLASH = String.fromCodePoint(92)

// Escape the segment delimiter itself first so a label containing a literal `\:` cannot be
// mistaken for an escaped colon once the real colons are escaped below.
function escapeSegment(segment: string): string {
  return segment.replaceAll(BACKSLASH, BACKSLASH + BACKSLASH).replaceAll(':', BACKSLASH + ':')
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
