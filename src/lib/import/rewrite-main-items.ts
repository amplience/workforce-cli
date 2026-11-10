import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {IdMap} from './id-map.js'
import type {ImporterDefinition, ImportOutcome, UnresolvedReference} from './importer.js'

import {unresolvedReason} from './engine.js'
import {rewriteItemReferences} from './rewrite-references.js'

/**
 * Remap the main entities' references and work out which are blocked by one that could not be resolved. The
 * references the pre-import scan already found keep its reasons; any other unmapped reference was only
 * discovered by running, so its reason comes from the dependency's outcome.
 */
export function rewriteMainItems<I, E extends {id: string}, C, U>(
  items: I[],
  options: {
    def: ImporterDefinition<I, E, C, U>
    idMap: IdMap
    knownUnresolved: Map<unknown, UnresolvedReference[]>
    outcomeBySourceId: Map<string, ImportOutcome>
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
  },
): {blocked: Map<I, UnresolvedReference[]>; rewritten: I[]} {
  const {def, idMap, knownUnresolved, outcomeBySourceId} = options
  const blocked = new Map<I, UnresolvedReference[]>()

  const rewritten = items.map((item) => {
    const {unmapped, value} =
      options.rewriteDependencies?.(item, idMap) ?? rewriteItemReferences(item, idMap, def.sourceId(item))
    const refs =
      knownUnresolved.get(item) ??
      unmapped.map((ref) => ({...ref, reason: unresolvedReason(outcomeBySourceId.get(ref.id))}))
    if (refs.length > 0) {
      blocked.set(value, refs)
    }

    return value
  })

  return {blocked, rewritten}
}
