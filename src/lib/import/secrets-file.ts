/** One `{from, to}` mapping read from a `--secrets-file`. */
export type SecretMapping = {from: string; to: string}

/** Parse a `--secrets-file`'s contents: `{"secrets": [{"from": "...", "to": "..."}]}`. */
export function parseSecretsFile(contents: string): SecretMapping[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(contents)
  } catch {
    throw new Error('Secrets file is not valid JSON')
  }

  const {secrets} = (parsed ?? {}) as {secrets?: unknown}
  if (!Array.isArray(secrets)) {
    throw new TypeError('Secrets file must contain a "secrets" array')
  }

  return secrets.map((entry, index) => {
    const {from, to} = (entry ?? {}) as {from?: unknown; to?: unknown}
    if (typeof from !== 'string' || typeof to !== 'string') {
      throw new TypeError(`Secrets file entry ${index + 1} must have "from" and "to" string properties`)
    }

    return {from, to}
  })
}

/** Replace every occurrence of each mapping's `from` with its `to` across raw import file contents. */
export function applySecrets(contents: string, secrets: SecretMapping[]): {replaced: string[]; result: string} {
  const replaced: string[] = []
  let result = contents
  for (const {from, to} of secrets) {
    const next = result.replaceAll(from, to)
    if (next !== result) replaced.push(from)
    result = next
  }

  return {replaced, result}
}
