import type {AllStagesImportSummary, DependencyImportSummary, ImportActionCounts} from '../../types/import.js'
import type {StageResult} from './orchestrate.js'

import {renderKeyValueTable} from '../table.js'

/** A one-line counts summary cell for the import summary tables. */
function countsCell(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

function summaryTitle(dryRun: boolean): string {
  return dryRun ? 'Import summary (dry run)' : 'Import summary'
}

/** The per-kind action counts of every stage that ran, keyed by kind. */
export function countsByKind(stages: StageResult[]): Record<string, ImportActionCounts> {
  const counts: Record<string, ImportActionCounts> = {}
  for (const stage of stages) {
    counts[stage.kind] = stage.counts
  }

  return counts
}

/** Render a combined summary of imported entities and their dependencies as a table. */
export function renderDependencyImportSummary(entityNoun: string, summary: DependencyImportSummary): string {
  const rows: Array<[string, string]> = Object.entries(summary.dependencies).map(([kind, counts]) => [
    kind,
    countsCell(counts),
  ])
  rows.push([`${entityNoun}s`, countsCell(summary.counts)])

  return renderKeyValueTable(summaryTitle(summary.dryRun), rows)
}

/** Render an `importAllStages` summary, one row per entity kind, as a table. */
export function renderAllStagesImportSummary(summary: AllStagesImportSummary): string {
  const rows: Array<[string, string]> = Object.entries(summary.counts).map(([kind, counts]) => [
    kind,
    countsCell(counts),
  ])

  return renderKeyValueTable(summaryTitle(summary.dryRun), rows)
}
