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
 * Parse the contents of a `.jsonl` file into flow objects. Each non-empty line
 * must be a JSON object containing string `label`, `description` and `flow`
 * properties; the `id` property is optional and used to detect whether a flow
 * already exists on the target hub.
 */
export function parseFlowsFile(contents: string): ImportFlow[] {
  const lines = contents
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

    const data = parsed as {description?: unknown; flow?: unknown; id?: unknown; label?: unknown}

    if (typeof data?.label !== 'string' || typeof data?.description !== 'string' || typeof data?.flow !== 'string') {
      throw new TypeError(`Line ${index + 1} must contain "label", "description" and "flow" string properties`)
    }

    const flow: ImportFlow = {description: data.description, flow: data.flow, label: data.label}

    if (typeof data.id === 'string') {
      flow.id = data.id
    }

    return flow
  })
}

/**
 * Fetch the set of flow ids that already exist on the given hub, used to decide
 * whether each imported flow should be created or updated.
 */
export async function fetchExistingFlowIds(token: string, hubId: string): Promise<Set<string>> {
  const flows = await fetchAllContentFlows(token, hubId)
  return new Set(flows.map((flow) => flow.id))
}
