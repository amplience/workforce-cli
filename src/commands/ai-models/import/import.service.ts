import type {AIModel} from '../../../types/ai-models.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {
  disableContentGenerationModel,
  enableContentGenerationModel,
  fetchContentGenerationModels,
} from '../ai-models.service.js'

export type AIModelImportAction = 'disabled' | 'enabled' | 'failed' | 'unchanged'

export type AIModelImportCounts = {
  disabled: number
  enabled: number
  failed: number
  unchanged: number
}

export type ImportAIModelConfig = {
  enabled: boolean
  id: string
}

export type ImportResult = {
  action: AIModelImportAction
  config: ImportAIModelConfig
  error?: string
}

export type ImportSummary = AIModelImportCounts & {
  dryRun: boolean
  results: ImportResult[]
  total: number
}

/**
 * Parse the contents of an import file into AI model configurations. The file
 * may be either a JSON array of objects or newline-delimited JSON (`.jsonl`)
 * with one object per line. Each entry must contain a string `id` and a boolean
 * `enabled`. AI models are matched by `id`, which is stable across hubs, so any
 * other properties (e.g. `label`) are ignored.
 */
export function parseAIModelConfigs(contents: string): ImportAIModelConfig[] {
  return parseImportFile(contents, toAIModelConfig, {
    arrayTypeError: 'File must contain a JSON array of AI model configurations',
  })
}

/**
 * Validate a parsed value as an AI model configuration and normalise it into an
 * `ImportAIModelConfig`. `location` describes where the value came from (e.g. a
 * line or array index) and is used in error messages.
 */
function toAIModelConfig(parsed: unknown, location: string): ImportAIModelConfig {
  const data = parsed as {enabled?: unknown; id?: unknown}

  if (typeof data?.id !== 'string' || typeof data?.enabled !== 'boolean') {
    throw new TypeError(`${location} must contain a string "id" and a boolean "enabled" property`)
  }

  return {enabled: data.enabled, id: data.id}
}

/**
 * Fetch the hub's AI models indexed by id, used to resolve each imported
 * configuration to the model it should enable or disable. AI models are global
 * and matched by id, which is stable across hubs.
 */
export async function fetchExistingModelsById(token: string, hubId: string): Promise<Map<string, AIModel>> {
  const models = await fetchContentGenerationModels(token, hubId)

  const byId = new Map<string, AIModel>()
  for (const model of models) {
    byId.set(model.id, model)
  }

  return byId
}

export type ImportContext = {
  dryRun: boolean
  existingById: Map<string, AIModel>
  hubId: string
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Apply a single AI model configuration, matching it against the hub's models by
 * id. When the model's enabled state already matches it is left unchanged; when
 * it differs the model is enabled or disabled. A configuration whose id is not
 * present on the hub is reported as a failure. When `dryRun` is set the outcome
 * is computed without calling the API.
 */
export async function importAIModelConfig(context: ImportContext, config: ImportAIModelConfig): Promise<ImportResult> {
  const {dryRun, existingById, hubId, token} = context

  const existing = existingById.get(config.id)

  if (existing === undefined) {
    return {action: 'failed', config, error: `Model "${config.id}" not found on hub`}
  }

  if (existing.enabled === config.enabled) {
    return {action: 'unchanged', config}
  }

  const action: AIModelImportAction = config.enabled ? 'enabled' : 'disabled'

  if (dryRun) {
    return {action, config}
  }

  try {
    await (config.enabled
      ? enableContentGenerationModel(token, hubId, config.id)
      : disableContentGenerationModel(token, hubId, config.id))

    return {action, config}
  } catch (error) {
    return {action: 'failed', config, error: error instanceof Error ? error.message : String(error)}
  }
}
