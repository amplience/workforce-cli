import {readdir, readFile, stat} from 'node:fs/promises'
import {extname, join} from 'node:path'

import type {JsonRecord} from '../../../types/json-to-csv.js'

import {CsvConversionError} from '../../../lib/csv-conversion-error.js'

const STDIN_SENTINEL = '-'

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasExtension = (path: string, extension: string) => extname(path).toLowerCase() === extension

function tryParseJson(text: string): undefined | {value: unknown} {
  try {
    return {value: JSON.parse(text)}
  } catch {
    return undefined
  }
}

function toRecord(value: unknown, location: string): JsonRecord {
  if (!isRecord(value)) {
    throw new CsvConversionError(`${location} is not a JSON object`)
  }

  return value
}

export function parseJsonLines(text: string, source: string): JsonRecord[] {
  return text.split('\n').flatMap((line, index) => {
    if (line.trim() === '') return []

    const location = `${source}, line ${index + 1}`
    const parsed = tryParseJson(line)
    if (parsed === undefined) {
      throw new CsvConversionError(`${location} is not valid JSON`)
    }

    return [toRecord(parsed.value, location)]
  })
}

export function parseJsonObject(text: string, source: string): JsonRecord {
  const parsed = tryParseJson(text)
  if (parsed === undefined) {
    throw new CsvConversionError(`${source} is not valid JSON`)
  }

  return toRecord(parsed.value, source)
}

async function readJsonFolder(path: string): Promise<JsonRecord[]> {
  const files = (await readdir(path))
    .filter((entry) => hasExtension(entry, '.json'))
    .sort()
    .map((entry) => join(path, entry))

  if (files.length === 0) {
    throw new CsvConversionError(`Input folder "${path}" has no .json files`)
  }

  const records: JsonRecord[] = []
  for (const file of files) {
    // sequential to avoid exhausting open file handles on large folders
    // eslint-disable-next-line no-await-in-loop
    records.push(parseJsonObject(await readFile(file, 'utf8'), `"${file}"`))
  }

  return records
}

async function readJsonLinesFile(path: string): Promise<JsonRecord[]> {
  if (!hasExtension(path, '.jsonl')) {
    throw new CsvConversionError(`Input "${path}" must be a .jsonl file or a folder of .json files`)
  }

  return parseJsonLines(await readFile(path, 'utf8'), `"${path}"`)
}

export async function readJsonRecords(path: string, readStdin: () => Promise<string>): Promise<JsonRecord[]> {
  if (path === STDIN_SENTINEL) {
    return parseJsonLines(await readStdin(), 'stdin')
  }

  let stats
  try {
    stats = await stat(path)
  } catch {
    throw new CsvConversionError(`Input not found: "${path}"`)
  }

  return stats.isDirectory() ? readJsonFolder(path) : readJsonLinesFile(path)
}
