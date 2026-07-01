import {stat} from 'node:fs/promises'

import {fetchAllContentFlows} from '../export/export.service.js'

export type ImportFlow = {
  description: string
  flow: string
  id?: string
  label: string
}

export type ImportAction = 'created' | 'failed' | 'skipped' | 'updated'

export type ImportResult = {
  action: ImportAction
  error?: string
  flow: ImportFlow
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
 * Parse the contents of an import file into flow objects. The file may be
 * either a JSON array of flow objects or newline-delimited JSON (`.jsonl`) with
 * one flow object per line. Each flow must contain string `label`,
 * `description` and `flow` properties; the `id` property is optional and used to
 * detect whether a flow already exists on the target hub.
 */
export function parseFlowsFile(contents: string): ImportFlow[] {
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
      throw new TypeError('File must contain a JSON array of flows')
    }

    return parsed.map((entry, index) => toImportFlow(entry, `Item ${index + 1}`))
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

    return toImportFlow(parsed, `Line ${index + 1}`)
  })
}

/**
 * Validate a parsed value as a flow object and normalise it into an
 * `ImportFlow`. `location` describes where the value came from (e.g. a line or
 * array index) and is used in error messages.
 */
function toImportFlow(parsed: unknown, location: string): ImportFlow {
  const data = parsed as {description?: unknown; flow?: unknown; id?: unknown; label?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string' || typeof data?.flow !== 'string') {
    throw new TypeError(`${location} must contain "label", "description" and "flow" string properties`)
  }

  const flow: ImportFlow = {description: data.description, flow: data.flow, label: data.label}

  if (typeof data.id === 'string') {
    flow.id = data.id
  }

  return flow
}

/**
 * Whether the given string resolves to a readable file on disk. Used to decide
 * whether a `--file` value is a path to load or the file contents themselves.
 */
export async function resolvesToFile(value: string): Promise<boolean> {
  try {
    const stats = await stat(value)
    return stats.isFile()
  } catch {
    return false
  }
}

/**
 * Fetch the set of flow ids that already exist on the given hub, used to decide
 * whether each imported flow should be created or updated.
 */
export async function fetchExistingFlowIds(token: string, hubId: string): Promise<Set<string>> {
  const flows = await fetchAllContentFlows(token, hubId)
  return new Set(flows.map((flow) => flow.id))
}
