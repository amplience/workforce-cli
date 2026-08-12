import type {ImportActionCounts} from '../../types/import.js'
import type {IdMap} from './id-map.js'
import type {ExistingIndex, ImporterDefinition, ImportOutcome} from './importer.js'

import {collectReferences} from '../flow-export/extract-references.js'
import {rewriteReferences} from '../flow-import/rewrite-references.js'
import {Spinner} from '../progress.js'
import {emptyCounts} from './counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from './engine.js'
import {isUnresolvedId} from './id-map.js'
import {forEachWithProgress} from './progress-loop.js'

/** One dependency type's importer paired with its parsed items. */
export type Stage = {
  // The importer/items are heterogeneous across stages; the definition keeps them aligned internally.
  def: ImporterDefinition<never, {id: string}, unknown, unknown>
  items: unknown[]
}

/** A dependency reference an item makes that could not be mapped to a target-hub id. */
export type UnresolvedReference = {
  /** The label of the item that references the unresolved dependency. */
  from: string
  /** The (source) id of the unresolved dependency. */
  id: string
  /** The kind of the unresolved dependency. */
  kind: string
  /** A human-readable explanation of why it could not be resolved. */
  reason: string
}

export type StageResult = {
  counts: ImportActionCounts
  kind: string
  outcomes: ImportOutcome[]
  unresolved: UnresolvedReference[]
}

export type OrchestrationResult = {
  idMap: IdMap
  /** Every processed item's outcome, indexed by its source id, for reason lookups. */
  outcomeBySourceId: Map<string, ImportOutcome>
  stages: StageResult[]
}

export type OrchestrateOptions = {
  dryRun: boolean
  /** Called after each item resolves, e.g. to log or persist a result line. */
  onResult?: (kind: string, outcome: ImportOutcome, spinner: Spinner) => void
  /** Called once per stage, before its items are processed. */
  onStageStart?: (kind: string, total: number) => void
}

/**
 * Import an entity's dependency graph in order, sharing one id-map and one
 * import-once cache. Before each stage, every item's dependency references are
 * rewritten with the id-map accumulated so far, so an entity created/updated in
 * an earlier stage is referenced by its target id here.
 */
export async function orchestrate(stages: Stage[], options: OrchestrateOptions): Promise<OrchestrationResult> {
  const idMap: IdMap = new Map()
  const cache = new Map<string, ImportOutcome>()
  const outcomeBySourceId = new Map<string, ImportOutcome>()
  const results: StageResult[] = []

  for (const stage of stages) {
    const def = stage.def as ImporterDefinition<unknown, {id: string}, unknown, unknown>

    // Remap each item's dependency references up front (using the id-map built by
    // earlier stages) so the existing-entity lookup and the import both see ids
    // that are valid on the target hub. Safe because stages are ordered so an item
    // never references another item in the same stage.
    const items = stage.items.map((item) => rewriteReferences(item, idMap))

    // eslint-disable-next-line no-await-in-loop
    const index = await loadIndex(def, items)
    const importAmbiguous = findAmbiguousImportKeys(items, def.matchKey, def.sourceId)
    const counts = emptyCounts()

    options.onStageStart?.(def.kind, items.length)

    // eslint-disable-next-line no-await-in-loop
    const outcomes = await forEachWithProgress<unknown, ImportOutcome>(items, {
      label: (item) => `Importing ${def.kind} "${def.label(item)}"`,
      onResult: (outcome, _item, _index, spinner) => options.onResult?.(def.kind, outcome, spinner),
      process: (item) => importItem(def, item, {cache, dryRun: options.dryRun, idMap, importAmbiguous, index}, counts),
    })

    for (const outcome of outcomes) {
      if (outcome.sourceId !== undefined) {
        outcomeBySourceId.set(outcome.sourceId, outcome)
      }
    }

    const unresolved = collectUnresolvedReferences(stage.items, def, idMap, outcomeBySourceId)

    results.push({counts, kind: def.kind, outcomes, unresolved})
  }

  return {idMap, outcomeBySourceId, stages: results}
}

/**
 * The dependency references an item makes that could not be mapped to a
 * target-hub id: those absent from the id-map (their type was never imported) or
 * mapped to an `unresolved-` placeholder (the dependency was skipped or failed).
 * `ai-model` ids are global and stable across hubs, so they are never remapped
 * and must not be reported. An item's own id is excluded so an item that was
 * itself skipped or failed is not reported as referencing itself.
 */
function collectUnresolvedReferences(
  items: unknown[],
  def: ImporterDefinition<unknown, {id: string}, unknown, unknown>,
  idMap: IdMap,
  outcomeBySourceId: Map<string, ImportOutcome>,
): UnresolvedReference[] {
  const unresolved: UnresolvedReference[] = []

  for (const item of items) {
    const ownId = def.sourceId(item)

    for (const ref of collectReferences(item)) {
      if (ref.kind === 'ai-model' || ref.id === ownId) {
        continue
      }

      const mapped = idMap.get(ref.id)
      if (mapped !== undefined && !isUnresolvedId(mapped)) {
        continue
      }

      unresolved.push({
        from: def.label(item),
        id: ref.id,
        kind: ref.kind,
        reason: unresolvedReason(outcomeBySourceId.get(ref.id)),
      })
    }
  }

  return unresolved
}

/** Explain why a dependency reference could not be mapped to a target-hub id. */
export function unresolvedReason(outcome: ImportOutcome | undefined): string {
  if (outcome === undefined) {
    return 'not found in the dependency files'
  }

  if (outcome.action === 'skipped' && outcome.reason !== undefined) {
    return outcome.reason
  }

  if (outcome.action === 'failed' && outcome.error !== undefined) {
    return `import failed - ${outcome.error}`
  }

  return 'could not be mapped to the target hub'
}

function loadIndex(
  def: ImporterDefinition<unknown, {id: string}, unknown, unknown>,
  items: unknown[],
): Promise<ExistingIndex<{id: string}>> {
  if (def.loadExisting) {
    return def.loadExisting(items, def.transport)
  }

  return def.transport.list().then((entities) => buildExistingIndex(entities, def.existingKey))
}
