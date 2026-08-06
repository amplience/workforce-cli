import type {ImportActionCounts} from '../../types/import.js'

import {renderKeyValueTable} from '../../lib/table.js'

/** The combined result of an import run: dependencies plus the parent entity. */
export type DependencyImportSummary = {
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  parent: ImportActionCounts
  parentKind: string
  total: number
}

function countsCell(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

/** Render a combined summary of the imported parent entities and their dependencies. */
export function renderDependencyImportSummary(summary: DependencyImportSummary): string {
  const rows: Array<[string, string]> = []

  for (const [kind, counts] of Object.entries(summary.dependencies)) {
    rows.push([kind, countsCell(counts)])
  }

  rows.push([summary.parentKind, countsCell(summary.parent)])

  const title = summary.dryRun ? 'Import summary (dry run)' : 'Import summary'
  return renderKeyValueTable(title, rows)
}
