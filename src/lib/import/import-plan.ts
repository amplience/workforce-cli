import type {ImportActionCounts} from '../../types/import.js'
import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {ImportOutcome} from './importer.js'

import {resolveEntityKind} from '../dependencies/entity-kinds.js'
import {renderKeyValueTable} from '../table.js'
import {emptyCounts} from './counts.js'
import {isDryRunPlaceholderId, isUnresolvedId} from './id-map.js'

export type PlannedKind = {
  counts: ImportActionCounts
  kind: string
}

export type ImportPlan = {
  kinds: PlannedKind[]
  /** Target-hub references of the existing entities the run will overwrite. */
  overwrites: EntityRef[]
}

export function renderPlan(kinds: PlannedKind[]): string {
  const rows: Array<[string, string]> = kinds.map(({counts, kind}) => [
    `${kind}s`,
    `${counts.created} to create, ${counts.updated} to overwrite, ${counts.skipped} to skip`,
  ])

  return renderKeyValueTable('Planned changes', rows)
}

export function totalCounts(kinds: PlannedKind[]): ImportActionCounts {
  const total = emptyCounts()
  for (const {counts} of kinds) {
    total.created += counts.created
    total.failed += counts.failed
    total.skipped += counts.skipped
    total.updated += counts.updated
  }

  return total
}

/**
 * The existing target-hub entities a planned run will overwrite. Creates are
 * excluded: a planned create has only a placeholder id and no prior state to
 * capture. The kind is derived from the id itself, so an entity reached through
 * any stage is backed up under the right file.
 */
export function overwrittenRefs(outcomes: ImportOutcome[]): EntityRef[] {
  const seen = new Set<string>()
  const refs: EntityRef[] = []

  for (const {targetId} of outcomes) {
    if (targetId === undefined || seen.has(targetId) || isDryRunPlaceholderId(targetId) || isUnresolvedId(targetId)) {
      continue
    }

    const kind = resolveEntityKind(targetId)
    if (kind === undefined) {
      continue
    }

    seen.add(targetId)
    refs.push({id: targetId, kind})
  }

  return refs
}
