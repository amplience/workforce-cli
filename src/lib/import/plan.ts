import type {ExistingIndex, ImporterDefinition} from './importer.js'

import {decideFor} from './engine.js'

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
