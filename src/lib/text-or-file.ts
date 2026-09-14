import {readFile, stat} from 'node:fs/promises'

/**
 * True when `value` looks like a file path rather than raw content: no
 * whitespace, and either contains a path separator or has a file extension.
 * Values starting with JSON delimiters (`"`, `{`, `[`) are always raw content.
 */
export function looksLikeFilePath(value: string): boolean {
  if (/^["{[]/.test(value)) return false
  return !/\s/.test(value) && (/[/\\]/.test(value) || /^[.~]/.test(value) || /\.[a-z]{1,8}$/i.test(value))
}

async function resolvesToFile(value: string): Promise<boolean> {
  try {
    const stats = await stat(value)
    return stats.isFile()
  } catch {
    return false
  }
}

export type TextOrFileResult = {source: string; value: string}

/**
 * Resolve `value` as literal text, or read it from disk when it points at an
 * existing file. Throws when `value` looks like a file path but no file
 * exists there, so a typo'd path never silently becomes literal content.
 */
export async function resolveTextOrFile(value: string): Promise<TextOrFileResult> {
  if (await resolvesToFile(value)) {
    try {
      const contents = await readFile(value, 'utf8')
      return {source: `"${value}"`, value: contents}
    } catch {
      throw new Error(`Could not read file at "${value}"`)
    }
  }

  if (looksLikeFilePath(value)) {
    throw new Error(`File not found: "${value}"`)
  }

  return {source: 'the provided contents', value}
}
