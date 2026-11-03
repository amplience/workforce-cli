import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {AiModelImportItem} from './importers/ai-model.js'
import type {Stage, UnresolvedReference} from './orchestrate.js'

import {collectReferences} from '../dependencies/extract-references.js'
import {DEPRECATED_MODEL_REASON, isDeprecatedAiModel} from './importers/ai-model.js'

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
  const deprecatedModelIds = new Set(
    stageEntities.flatMap(({item, kind}) =>
      kind === 'ai-model' && isDeprecatedAiModel(item as AiModelImportItem) ? [(item as AiModelImportItem).id] : [],
    ),
  )

  const blockedIds = new Set<string>()
  let result: UnresolvedScan = new Map()
  let previousSize = -1

  // Blocking only ever grows the blocked set, so this terminates once a pass adds nothing.
  while (blockedIds.size !== previousSize) {
    previousSize = blockedIds.size
    result = new Map()

    for (const entity of entities) {
      const unresolved = entity.references.flatMap((ref): UnresolvedReference[] => {
        // AI-model ids are global and never remapped, so only a deprecated model is unresolved.
        // A model has no sourceId, so its own id is read as a reference and must be ignored.
        if (ref.kind === 'ai-model') {
          return entity.kind !== 'ai-model' && deprecatedModelIds.has(ref.id)
            ? [{...ref, from: entity.label, reason: DEPRECATED_MODEL_REASON}]
            : []
        }

        if (!idsInDirectory.has(ref.id)) {
          return [{...ref, from: entity.label, reason: NOT_IN_DEPENDENCY_FILES}]
        }

        return blockedIds.has(ref.id) ? [{...ref, from: entity.label, reason: BLOCKED_DEPENDENCY}] : []
      })

      if (unresolved.length > 0) {
        result.set(entity.item, unresolved)
        if (entity.id !== undefined) {
          blockedIds.add(entity.id)
        }
      }
    }
  }

  return result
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
