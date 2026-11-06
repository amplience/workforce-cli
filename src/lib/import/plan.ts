import type {ExistingIndex, ImporterDefinition} from './importer.js'
import type {SkippedEntity} from './skipped-entities.js'

import {ambiguityReason, decideFor} from './engine.js'

/**
 * The existing entities an import run would overwrite: every item whose
 * decision is `update`, in item order, de-duplicated by entity id (several
 * items can resolve to the same existing entity's key across `sourceId`
 * dedupe, though the engine already dedupes on `sourceId` — this guards the
 * key-collision case too). Creates, reuses, skips and ambiguous items are
 * never included, so a plan never over-reports what will change.
 */
export function planOverwrites<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  items: I[],
  index: ExistingIndex<E>,
  importAmbiguous: Set<string>,
): E[] {
  const seen = new Set<string>()
  const overwrites: E[] = []

  for (const item of items) {
    const key = def.matchKey(item)
    const decision = decideFor(def, item, key, {importAmbiguous, index})

    if (decision?.kind === 'update' && !seen.has(decision.existing.id)) {
      seen.add(decision.existing.id)
      overwrites.push(decision.existing)
    }
  }

  return overwrites
}

/**
 * The existing entities an import run reuses as-is: every item whose decision
 * is `reuse` (e.g. a globally-managed custom template or a public extension),
 * in item order, de-duplicated by entity id. These are never overwritten, but
 * a pre-import snapshot still needs to capture them — otherwise a later
 * `--with-dependencies` restore from that snapshot has no record of them and
 * reports them as an unresolved dependency, even though the original import
 * never touched them.
 */
export function planReuses<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  items: I[],
  index: ExistingIndex<E>,
  importAmbiguous: Set<string>,
): E[] {
  const seen = new Set<string>()
  const reuses: E[] = []

  for (const item of items) {
    const key = def.matchKey(item)
    const decision = decideFor(def, item, key, {importAmbiguous, index})

    if (decision?.kind === 'reuse' && !seen.has(decision.existing.id)) {
      seen.add(decision.existing.id)
      reuses.push(decision.existing)
    }
  }

  return reuses
}

/**
 * How many of `total` items a run would create, update and skip. Items outside `importable`
 * (e.g. blocked by unresolved dependencies), ambiguous ones, and those the importer decides to
 * skip or reuse are counted as skipped.
 */
export function countPlannedActions<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  importable: I[],
  options: {importAmbiguous: Set<string>; index: ExistingIndex<E>; total: number},
): {toCreate: number; toSkip: number; toUpdate: number} {
  const {importAmbiguous, index, total} = options
  let toCreate = 0
  let toUpdate = 0

  for (const item of importable) {
    const kind = decideFor(def, item, def.matchKey(item), {importAmbiguous, index})?.kind
    if (kind === 'create') {
      toCreate++
    } else if (kind === 'update') {
      toUpdate++
    }
  }

  return {toCreate, toSkip: total - toCreate - toUpdate, toUpdate}
}

/**
 * The items a run would skip because something is wrong with them: ambiguous keys and skip decisions.
 * An item matched to an existing entity and left as it is (`reuse`) is not a problem, so it is not listed.
 */
export function plannedItemSkips<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  items: I[],
  options: {importAmbiguous: Set<string>; index: ExistingIndex<E>; kind: string},
): SkippedEntity[] {
  const {importAmbiguous, index, kind} = options

  return items.flatMap((item) => {
    const key = def.matchKey(item)
    const ambiguity = ambiguityReason(def, item, key, {importAmbiguous, index})
    if (ambiguity !== undefined) {
      return [{kind, label: def.label(item), reason: ambiguity}]
    }

    const decision = decideFor(def, item, key, {importAmbiguous, index})
    return decision?.kind === 'skip' ? [{kind, label: def.label(item), reason: decision.reason}] : []
  })
}
