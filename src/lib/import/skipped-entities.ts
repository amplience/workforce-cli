import type {ImportOutcome} from './importer.js'

/** An entity an import skips, and why. */
export type SkippedEntity = {kind: string; label: string; reason: string}

/**
 * Whether an item was skipped because something is wrong with it, as opposed to being matched to an existing
 * entity and left as it is. A matched entity has a target id, so anything that references it still resolves;
 * a skipped item without one leaves its dependants unresolved.
 */
export function isProblemSkip(outcome: ImportOutcome): boolean {
  return outcome.action === 'skipped' && outcome.reason !== undefined && outcome.targetId === undefined
}

/** The problem skips among the outcomes of each entity kind. */
export function skippedEntities(groups: Array<{kind: string; outcomes: ImportOutcome[]}>): SkippedEntity[] {
  return groups.flatMap(({kind, outcomes}) =>
    outcomes.flatMap((outcome) =>
      isProblemSkip(outcome)
        ? [{kind, label: outcome.label ?? outcome.sourceId ?? '', reason: outcome.reason as string}]
        : [],
    ),
  )
}

/** The rows of the skipped-entities table: entity, reason. */
export function skippedRows(entities: SkippedEntity[]): string[][] {
  return entities.map(({kind, label, reason}) => [`${kind}\n${label}`, reason])
}
