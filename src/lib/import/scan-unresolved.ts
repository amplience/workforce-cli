import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {UnresolvedReference} from './importer.js'
import type {AiModelImportItem} from './importers/ai-model.js'
import type {InstanceImportItem} from './importers/extension-instance.js'
import type {FlowImportItem} from './importers/flow.js'
import type {WebhookImportItem} from './importers/webhook.js'
import type {Stage} from './orchestrate.js'
import type {SkippedEntity} from './skipped-entities.js'

import {collectReferences} from '../dependencies/extract-references.js'
import {describeUnresolved} from './engine.js'
import {DEPRECATED_MODEL_REASON, isDeprecatedAiModel} from './importers/ai-model.js'
import {hasPlaceholderEnvSecret, PLACEHOLDER_ENV_SECRET_REASON} from './importers/extension-instance.js'
import {INVALID_FLOW_JSON_REASON, isInvalidFlowJson} from './importers/flow.js'
import {isMissingWebhookSecret, MISSING_SECRET_REASON} from './importers/webhook.js'

/** An entity to scan: a stage item, or a main entity (e.g. a flow) that is imported after the stages. */
export type ScanEntity = {
  id?: string
  item: unknown
  kind: string
  label: string
  references: EntityRef[]
}

/** The unresolved references of every blocked item, keyed by the (original, un-rewritten) item. */
export type UnresolvedScan = Map<unknown, UnresolvedReference[]>

export const NOT_IN_DEPENDENCY_FILES = 'not found in the dependency files'
export const BLOCKED_DEPENDENCY = 'it has unresolved dependencies'

function skipReason(kind: string, item: unknown): string | undefined {
  switch (kind) {
    case 'ai-model': {
      return isDeprecatedAiModel(item as AiModelImportItem) ? DEPRECATED_MODEL_REASON : undefined
    }

    // Main-file entities are keyed by their display noun ("extension instance"), stage items by the importer kind.
    case 'extension-instance':
    case 'extension instance': {
      return hasPlaceholderEnvSecret(item as InstanceImportItem) ? PLACEHOLDER_ENV_SECRET_REASON : undefined
    }

    case 'flow': {
      return isInvalidFlowJson(item as FlowImportItem) ? INVALID_FLOW_JSON_REASON : undefined
    }

    case 'webhook': {
      return isMissingWebhookSecret(item as WebhookImportItem) ? MISSING_SECRET_REASON : undefined
    }

    default: {
      return undefined
    }
  }
}

/**
 * Find every item that can never be imported because a dependency is missing
 * from the import data, before any stage runs. A reference is unresolved when
 * its id is not among the stage items' ids, or when it points at an item that
 * is itself unresolved (so a blocked dependency blocks its dependants, however
 * deep). References that only a live import can resolve (transport failures,
 * ambiguous matches) are not knowable here.
 */
export function scanUnresolvedReferences(stages: Stage[], mainEntities: ScanEntity[] = []): UnresolvedScan {
  const stageEntities = stages.flatMap((stage) => stageScanEntities(stage))
  const idsInDirectory = new Set(stageEntities.flatMap((entity) => (entity.id === undefined ? [] : [entity.id])))
  const entities = [...stageEntities, ...mainEntities]

  const blockedIds = new Map<string, string>()
  for (const {id, item, kind} of stageEntities) {
    const reason = skipReason(kind, item)
    if (id !== undefined && reason !== undefined) {
      blockedIds.set(id, reason)
    }
  }

  let result: UnresolvedScan = new Map()
  let previousSize = -1

  // Blocking only ever grows the blocked set, so this terminates once a pass adds nothing.
  while (blockedIds.size !== previousSize) {
    previousSize = blockedIds.size
    result = new Map()

    for (const entity of entities) {
      const unresolved = entity.references.flatMap((ref): UnresolvedReference[] => {
        if (!idsInDirectory.has(ref.id)) {
          return [{...ref, reason: NOT_IN_DEPENDENCY_FILES}]
        }

        const reason = blockedIds.get(ref.id)
        return reason === undefined ? [] : [{...ref, reason}]
      })

      if (unresolved.length > 0) {
        result.set(entity.item, unresolved)
        if (entity.id !== undefined) {
          blockedIds.set(entity.id, BLOCKED_DEPENDENCY)
        }
      }
    }
  }

  return result
}

/**
 * Every entity that will be skipped, as far as can be known before the run: those blocked by an unresolved
 * dependency in `scan`, and those whose importer will skip them regardless of their dependencies.
 */
export function plannedSkips(stages: Stage[], mainEntities: ScanEntity[], scan: UnresolvedScan): SkippedEntity[] {
  return [...stages.flatMap((stage) => stageScanEntities(stage)), ...mainEntities].flatMap(({item, kind, label}) => {
    const unresolved = scan.get(item)
    const reason = unresolved === undefined ? skipReason(kind, item) : describeUnresolved(unresolved)
    return reason === undefined ? [] : [{kind, label, reason}]
  })
}

function stageScanEntities(stage: Stage): ScanEntity[] {
  const def = stage.def as unknown as {
    dependencyReferences?: (item: unknown) => EntityRef[]
    kind: string
    label: (item: unknown) => string
    sourceId: (item: unknown) => string | undefined
  }

  return stage.items.map((item) => {
    const id = def.sourceId(item)
    return {
      id,
      item,
      kind: def.kind,
      label: def.label(item),
      references: def.dependencyReferences?.(item) ?? collectReferences(item, id),
    }
  })
}
