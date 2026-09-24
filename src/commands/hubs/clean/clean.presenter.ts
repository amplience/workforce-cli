import type {ImportRecordSummary} from '../../../lib/backup/import-record.js'
import type {ImportActionCounts} from '../../../types/import.js'
import type {CleanTargets} from './clean.service.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/** The machine-readable result of a `hubs clean` run. */
export type HubCleanSummary = {
  backup?: ImportRecordSummary
  /** Per-kind outcome counts, in the order each kind was processed. */
  entities: Record<string, ImportActionCounts>
  hubId: string
  hubName: string
  total: number
}

function countsCell(counts: ImportActionCounts): string {
  return `${counts.deleted} deleted, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

/** Render what a `hubs clean` run is about to remove, before the destructive confirmation prompt. */
export function renderCleanPreview(hubName: string, targets: CleanTargets): string {
  const rows: Array<[string, string]> = []

  for (const [kind, entities] of Object.entries(targets.deletions)) {
    if (entities.length > 0) {
      rows.push([kind, `${entities.length} to delete`])
    }
  }

  if (targets.modelsToEnable.length > 0) {
    rows.push(['ai-model', `${targets.modelsToEnable.length} to enable`])
  }

  return renderKeyValueTable(`This will permanently remove the following from "${hubName}"`, rows)
}

/** Render the result of a `hubs clean` run as a table, one row per entity kind. */
export function renderCleanSummary(summary: HubCleanSummary): string {
  const rows: Array<[string, string]> = Object.entries(summary.entities).map(([kind, counts]) => [
    kind,
    countsCell(counts),
  ])

  return renderKeyValueTable(`Cleaned hub "${summary.hubName}"`, rows)
}
