import type {ImportActionCounts} from '../../types/import.js'
import type {IdMap} from './id-map.js'
import type {ExistingIndex, ImporterDefinition, ImportOutcome} from './importer.js'

import {rewriteReferences} from '../flow-import/rewrite-references.js'
import {emptyCounts} from './counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from './engine.js'

/** One dependency type's importer paired with its parsed items. */
export type Stage = {
  // The importer/items are heterogeneous across stages; the definition keeps them aligned internally.
  def: ImporterDefinition<never, {id: string}, unknown, unknown>
  items: unknown[]
}

export type StageResult = {
  counts: ImportActionCounts
  kind: string
  outcomes: ImportOutcome[]
}

export type OrchestrationResult = {
  idMap: IdMap
  stages: StageResult[]
}

/**
 * Import an entity's dependency graph in order, sharing one id-map and one
 * import-once cache. Before each stage, every item's dependency references are
 * rewritten with the id-map accumulated so far, so an entity created/updated in
 * an earlier stage is referenced by its target id here.
 */
export async function orchestrate(stages: Stage[], options: {dryRun: boolean}): Promise<OrchestrationResult> {
  const idMap: IdMap = new Map()
  const cache = new Map<string, ImportOutcome>()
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
    const outcomes: ImportOutcome[] = []

    for (const item of items) {
      // eslint-disable-next-line no-await-in-loop
      const outcome = await importItem(
        def,
        item,
        {cache, dryRun: options.dryRun, idMap, importAmbiguous, index},
        counts,
      )
      outcomes.push(outcome)
    }

    results.push({counts, kind: def.kind, outcomes})
  }

  return {idMap, stages: results}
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
