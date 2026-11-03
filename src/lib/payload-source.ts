import {createReadStream} from 'node:fs'
import {readdir, readFile, stat} from 'node:fs/promises'
import path from 'node:path'
import {createInterface} from 'node:readline'

import {UserInputError} from './user-input-error.js'

export type PayloadItem = ({error: string} | {payload: Record<string, unknown>}) & {ref: string}

export type PayloadSource = {
  /** Yields one item per record or file; invalid ones are yielded as errors rather than thrown. */
  items(): AsyncGenerator<PayloadItem>
  total: number
}

/** Unlike `parseImportFile`, a bad record is returned as an error so one bad line never aborts the whole run. */
export function parsePayload(text: string): {error: string} | {payload: Record<string, unknown>} {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return {error: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`}
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {error: 'Payload must be a JSON object'}
  }

  return {payload: parsed as Record<string, unknown>}
}

// Streams line by line instead of `resolveFlagFile`/`parseImportFile`, which load the whole file into memory.
function lineReader(filePath: string): AsyncIterable<string> {
  return createInterface({crlfDelay: Infinity, input: createReadStream(filePath, {encoding: 'utf8'})})
}

// Yields the original file line number (blank lines still count) so failures point at the real line.
export async function* readLines(filePath: string): AsyncGenerator<{line: number; text: string}> {
  let line = 0
  for await (const text of lineReader(filePath)) {
    line++
    if (text.trim() !== '') {
      yield {line, text}
    }
  }
}

// A separate pass so the total is known for progress without buffering the file.
async function countLines(filePath: string): Promise<number> {
  let total = 0
  for await (const text of lineReader(filePath)) {
    if (text.trim() !== '') {
      total++
    }
  }

  return total
}

// Only `.jsonl` is accepted: a JSON array can't be streamed, so `parseImportFile`'s `[`-array support is not used.
async function openJsonlFile(filePath: string): Promise<PayloadSource> {
  const total = await countLines(filePath)

  return {
    async *items() {
      for await (const {line, text} of readLines(filePath)) {
        yield {ref: `line ${line}`, ...parsePayload(text)}
      }
    },
    total,
  }
}

// Files are read lazily, one per iteration, so a large folder is never held in memory at once.
async function openJsonFolder(folderPath: string): Promise<PayloadSource> {
  const entries = await readdir(folderPath, {withFileTypes: true})
  const files = entries
    .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === '.json')
    .map((entry) => entry.name)
    .sort()

  return {
    async *items() {
      for (const file of files) {
        // eslint-disable-next-line no-await-in-loop
        const text = await readFile(path.join(folderPath, file), 'utf8').catch(() => {})
        yield {ref: file, ...(text === undefined ? {error: 'Could not read file'} : parsePayload(text))}
      }
    },
    total: files.length,
  }
}

/** Open a `.jsonl` file or a folder of `.json` files as a stream of webhook payloads. */
export async function openPayloadSource(inputPath: string): Promise<PayloadSource> {
  const info = await stat(inputPath).catch(() => {})

  if (info === undefined) {
    throw new UserInputError(`Input not found: "${inputPath}"`)
  }

  if (info.isDirectory()) {
    return openJsonFolder(inputPath)
  }

  if (path.extname(inputPath).toLowerCase() !== '.jsonl') {
    throw new UserInputError(`Input "${inputPath}" must be a .jsonl file or a folder of .json files`)
  }

  return openJsonlFile(inputPath)
}
