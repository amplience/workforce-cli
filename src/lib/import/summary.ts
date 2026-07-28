import type {ImportResult, ImportSummary} from '../../types/import.js'

import {renderKeyValueTable} from '../table.js'
import {emptyCounts, tally} from './counts.js'

export {countsLine} from './counts.js'

export const DRY_RUN_PREFIX = '[dry run] '

export function summarise<TResult extends ImportResult>(
  results: TResult[],
  options: {dryRun: boolean},
): ImportSummary<TResult> {
  const counts = emptyCounts()
  for (const result of results) {
    tally(counts, result.action)
  }

  return {counts, dryRun: options.dryRun, results, total: results.length}
}

export function renderImportSummary(
  summary: {dryRun: boolean; total: number},
  nounRows: Array<[string, string]>,
): string {
  const rows: Array<[string, string]> = [['Total', String(summary.total)], ...nounRows]
  const table = renderKeyValueTable('Import summary', rows)

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
