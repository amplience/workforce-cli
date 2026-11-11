// A file normally ends with a newline that isn't part of the secret and would break signature verification.
// Deliberately not `.trim()`: a signing secret is arbitrary text, so leading or trailing spaces may be part
// of it and trimming them would silently break signature verification.
export function stripTrailingNewline(value: string): string {
  return value.replace(/\r?\n$/, '')
}
