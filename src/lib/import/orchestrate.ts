import type {ImportActionCounts} from '../../types/import.js'
import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {IdMap} from './id-map.js'
import type {ExistingIndex, ImporterDefinition, ImportOutcome} from './importer.js'

import {collectReferences} from '../dependencies/extract-references.js'
import {Spinner} from '../progress.js'
import {describeRateLimitWait, setRateLimitListener} from '../rate-limiter.js'
import {emptyCounts} from './counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from './engine.js'
import {planOverwrites, planReuses} from './plan.js'
import {forEachWithProgress} from './progress-loop.js'
import {rewriteReferences} from './rewrite-references.js'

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
  /** References found unresolved while running that the caller's `knownUnresolved` did not already cover. */
  unresolved: UnresolvedReference[]
}

export type OrchestrationResult = {
  idMap: IdMap
  outcomeBySourceId: Map<string, ImportOutcome>
  stages: StageResult[]
}

export type UnresolvedReference = EntityRef & {
  from: string
  /** Why the reference is unresolved, when already known (otherwise derived from the dependency's outcome). */
  reason?: string
}

export type OrchestrateOptions = {
  dryRun: boolean
  /**
   * Items already known to be unresolved before any stage runs (e.g. from `scanUnresolvedReferences`),
   * keyed by the original stage item. They are skipped without being re-discovered or re-reported.
   */
  knownUnresolved?: Map<unknown, UnresolvedReference[]>
  /** Called after each item resolves, e.g. to log or persist a result line. */
  onResult?: (kind: string, outcome: ImportOutcome, spinner: Spinner) => void
  /** Called once per stage, after all its items have been processed and its spinner has stopped. */
  onStageEnd?: (kind: string, total: number, counts: ImportActionCounts) => void
  /**
   * Called once per stage with the existing entities it would overwrite or
   * reuse as-is, after the stage's existing-entity index is built but before
   * any of its items are applied. Awaited before the stage mutates, so a
   * caller that snapshots these entities (e.g. for a pre-import backup) and
   * throws on failure aborts the run before this stage's entities are touched
   * — earlier stages have already been applied by this point, though.
   */
  onStagePlanned?: (kind: string, existingEntities: Array<{id: string}>, spinner: Spinner) => Promise<void>
  /** Called once per stage, before its items are processed, with the stage's spinner. */
  onStageStart?: (kind: string, total: number, spinner: Spinner) => void
  /** When true, no stage ever creates or updates - only matches existing entities by key, recording their id. */
  resolveOnly?: boolean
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
  const results: StageResult[] = []
  const outcomeBySourceId = new Map<string, ImportOutcome>()

  for (const stage of stages) {
    const def = stage.def as ImporterDefinition<unknown, {id: string}, unknown, unknown>

    // Remap each item's dependency references up front (using the id-map built by
    // earlier stages) so the existing-entity lookup and the import both see ids
    // that are valid on the target hub. Safe because stages are ordered so an item
    // never references another item in the same stage.
    const items = stage.items.map((item) => rewriteReferences(item, idMap))

    // A resolve-only stage never imports its items, so their own references cannot be broken by it.
    const unresolvedByItem = new Map<unknown, UnresolvedReference[]>()
    const discovered: UnresolvedReference[] = []
    if (!options.resolveOnly) {
      for (const [index, item] of items.entries()) {
        const known = options.knownUnresolved?.get(stage.items[index])
        if (known !== undefined) {
          unresolvedByItem.set(item, known)
          continue
        }

        const refs = collectUnresolvedReferences(stage.items[index], def, idMap)
        if (refs.length > 0) {
          unresolvedByItem.set(item, refs)
          discovered.push(...refs)
        }
      }
    }

    // Blocked items are never imported, so they must not feed ambiguity checks, existing-entity
    // lookups or backups with ids that belong to the source hub.
    const importable = items.filter((item) => !unresolvedByItem.has(item))
    const importAmbiguous = findAmbiguousImportKeys(importable, def.matchKey, def.sourceId)
    const counts = emptyCounts()

    const verb = options.resolveOnly ? 'Resolving' : 'Importing'

    // One spinner spans loadIndex and item processing so a rate-limit wait during
    // either phase is still shown, instead of the terminal going silent.
    const spinner = new Spinner(`${verb} ${items.length} ${def.kind}(s)`).start()
    const previousListener = setRateLimitListener((wait) => spinner.countdown(wait.waitMs, describeRateLimitWait(wait)))
    let outcomes: ImportOutcome[]
    try {
      options.onStageStart?.(def.kind, items.length, spinner)

      // eslint-disable-next-line no-await-in-loop
      const index = await loadIndex(def, importable)

      // A reused entity (e.g. a globally-managed custom template) is never overwritten,
      // but a restore built from this stage's snapshot still needs it on record, or a
      // reference to it is reported as an unresolved dependency during that restore.
      // eslint-disable-next-line no-await-in-loop
      await options.onStagePlanned?.(
        def.kind,
        [
          ...planOverwrites(def, importable, index, importAmbiguous),
          ...planReuses(def, importable, index, importAmbiguous),
        ],
        spinner,
      )

      // eslint-disable-next-line no-await-in-loop
      outcomes = await forEachWithProgress<unknown, ImportOutcome>(items, {
        label: (item) => `${options.dryRun ? '[dry-run] ' : ''}${verb} ${def.kind} "${def.label(item)}"`,
        onResult: (outcome, _item, _index, itemSpinner) => options.onResult?.(def.kind, outcome, itemSpinner),
        process: (item) =>
          importItem(
            def,
            item,
            {
              cache,
              dryRun: options.dryRun,
              idMap,
              importAmbiguous,
              index,
              resolveOnly: options.resolveOnly,
              unresolved: (item) => unresolvedByItem.get(item) ?? [],
            },
            counts,
          ),
        spinner,
      })
    } finally {
      spinner.stop()
      setRateLimitListener(previousListener)
    }

    options.onStageEnd?.(def.kind, items.length, counts)

    for (const outcome of outcomes) {
      if (outcome.sourceId !== undefined) {
        outcomeBySourceId.set(outcome.sourceId, outcome)
      }
    }

    results.push({counts, kind: def.kind, outcomes, unresolved: discovered})
  }

  return {idMap, outcomeBySourceId, stages: results}
}

function collectUnresolvedReferences(
  item: unknown,
  def: ImporterDefinition<unknown, {id: string}, unknown, unknown>,
  idMap: IdMap,
): UnresolvedReference[] {
  return (def.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item))).flatMap((ref) =>
    ref.kind === 'ai-model' || idMap.has(ref.id) ? [] : [{...ref, from: def.label(item)}],
  )
}

export function loadIndex<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  items: I[],
): Promise<ExistingIndex<E>> {
  if (def.loadExisting) {
    return def.loadExisting(items, def.transport)
  }

  return def.transport.list().then((entities) => buildExistingIndex(entities, def.existingKey))
}
