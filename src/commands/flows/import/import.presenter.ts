import type {ImportActionCounts} from '../../../types/import.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/** The combined result of a `flows import` run (flows plus any dependencies). */
export type FlowsImportSummary = {
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  flows: ImportActionCounts
  total: number
}

function countsCell(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

/** Render a combined summary of the imported flows and their dependencies. */
export function renderFlowsImportSummary(summary: FlowsImportSummary): string {
  const rows: Array<[string, string]> = []

  for (const [kind, counts] of Object.entries(summary.dependencies)) {
    rows.push([kind, countsCell(counts)])
  }

  rows.push(['flows', countsCell(summary.flows)])

  const title = summary.dryRun ? 'Import summary (dry run)' : 'Import summary'
  return renderKeyValueTable(title, rows)
}
