import type {AIModel} from '../../../types/ai-models.js'
import type {Decision, ImporterDefinition, ImporterTransport} from '../importer.js'

/** An AI-model configuration as read from an exported dependency file. */
export type AiModelImportItem = {enabled: boolean; id: string; label?: string; lifecycle?: {stage: string}}

export type AiModelUpdateInput = {enabled: boolean; hubId: string; id: string}
/** AI models are never created; the create input is unused. */
export type AiModelTransport = ImporterTransport<AIModel, never, AiModelUpdateInput>

export const DEPRECATED_MODEL_REASON = 'model has been deprecated'

/** A RETIRED model can't be enabled/disabled going forward, regardless of its current state. */
export function isDeprecatedAiModel(model: {lifecycle?: {stage?: string}}): boolean {
  return model.lifecycle?.stage === 'RETIRED'
}

function toItem(parsed: unknown, location: string): AiModelImportItem {
  const data = parsed as {enabled?: unknown; id?: unknown; label?: unknown; lifecycle?: {stage?: unknown}}
  if (typeof data?.id !== 'string' || typeof data?.enabled !== 'boolean') {
    throw new TypeError(`${location} must contain an "id" string and an "enabled" boolean property`)
  }

  return {
    enabled: data.enabled,
    id: data.id,
    label: typeof data.label === 'string' ? data.label : undefined,
    lifecycle: typeof data.lifecycle?.stage === 'string' ? {stage: data.lifecycle.stage} : undefined,
  }
}

/**
 * Importer for AI models — matched by global id. Models are never created or
 * remapped; only their per-hub `enabled` state is applied. A model absent from
 * the hub, or RETIRED, is skipped with a warning.
 */
export function createAiModelImporter(
  transport: AiModelTransport,
  hubId: string,
  parse: (contents: string) => AiModelImportItem[],
): ImporterDefinition<AiModelImportItem, AIModel, never, AiModelUpdateInput> {
  const decide = (
    item: AiModelImportItem,
    existing: AIModel | undefined,
    _index: unknown,
    resolveOnly: boolean,
  ): Decision<AIModel> => {
    if (existing === undefined) {
      return {kind: 'skip', reason: `model "${item.id}" is not available on this hub`}
    }

    if (isDeprecatedAiModel(existing)) {
      return {kind: 'skip', reason: DEPRECATED_MODEL_REASON}
    }

    if (resolveOnly) {
      return {existing, kind: 'update'}
    }

    if (existing.enabled === item.enabled) {
      return {existing, kind: 'reuse', reason: `already ${item.enabled ? 'enabled' : 'disabled'} on this hub`}
    }

    return {existing, kind: 'update'}
  }

  return {
    buildCreate() {
      throw new Error('AI models cannot be created')
    },
    buildUpdate: (item, existing) => ({enabled: item.enabled, hubId, id: existing.id}),
    decide,
    existingKey: (entity) => entity.id,
    kind: 'ai-model',
    label: (item) => item.label ?? item.id,
    matchKey: (item) => item.id,
    parse,
    // AI-model ids are global and stable — never remapped.
    sourceId: (): string | undefined => undefined,
    transport,
  }
}

export {toItem as toAiModelItem}
