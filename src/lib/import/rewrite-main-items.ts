import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {IdMap} from './id-map.js'
import type {ImporterDefinition, ImportOutcome} from './importer.js'
import type {UnresolvedReference} from './orchestrate.js'
import type {ImportReporter} from './reporter.js'

import {rewriteItemReferences} from './rewrite-references.js'
import {recordSkipped, type SkippedEntities, unresolvedReason} from './skipped-entities.js'

/**
 * Remap the main entities' references and work out which are blocked. References the pre-import scan already
 * covered are not recorded again; the rest were only discovered by running, and are reported as they are found.
 */
export function rewriteMainItems<I, E extends {id: string}, C, U>(
  items: I[],
  options: {
    announce: boolean
    def: ImporterDefinition<I, E, C, U>
    entityNoun: string
    idMap: IdMap
    knownUnresolved: Map<unknown, UnresolvedReference[]>
    outcomeBySourceId: Map<string, ImportOutcome>
    reporter: ImportReporter
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
    skipped: SkippedEntities
  },
): {blocked: Map<I, EntityRef[]>; rewritten: I[]} {
  const {announce, def, entityNoun, idMap, knownUnresolved, outcomeBySourceId, reporter, skipped} = options
  const blocked = new Map<I, EntityRef[]>()

  const rewritten = items.map((item) => {
    const {unmapped, value} =
      options.rewriteDependencies?.(item, idMap) ?? rewriteItemReferences(item, idMap, def.sourceId(item))
    const known = knownUnresolved.get(item)
    for (const ref of known === undefined ? unmapped : []) {
      const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
      recordSkipped(skipped, {kind: entityNoun, label: def.label(value)}, {dependency: ref, reason})
      if (announce) {
        reporter.toTerminalAndLog(
          `Unresolved ${ref.kind} dependency "${ref.id}" in ${entityNoun} "${def.label(value)}" - ${reason}`,
        )
      }
    }

    const refs = known ?? unmapped
    if (refs.length > 0) {
      blocked.set(value, refs)
    }

    return value
  })

  return {blocked, rewritten}
}
