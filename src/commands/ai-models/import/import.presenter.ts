import {renderKeyValueTable} from '../../../lib/table.js'
import {AIModelImportCounts, ImportResult, ImportSummary} from './import.service.js'

const DRY_RUN_PREFIX = '[dry run] '

function emptyCounts(): AIModelImportCounts {
  return {disabled: 0, enabled: 0, failed: 0, unchanged: 0}
}

export function buildImportSummary(results: ImportResult[], options: {dryRun: boolean}): ImportSummary {
  const counts = emptyCounts()
  for (const result of results) {
    counts[result.action] += 1
  }

  return {
    disabled: counts.disabled,
    dryRun: options.dryRun,
    enabled: counts.enabled,
    failed: counts.failed,
    results,
    total: results.length,
    unchanged: counts.unchanged,
  }
}

export function formatResultLines(result: ImportResult, dryRun: boolean): string[] {
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeModel(result)]
}

function describeModel(result: ImportResult): string {
  const target = `"${result.config.id}"`

  switch (result.action) {
    case 'disabled': {
      return `Disabled model ${target}`
    }

    case 'enabled': {
      return `Enabled model ${target}`
    }

    case 'failed': {
      return `Failed to import model ${target}${result.error ? `: ${result.error}` : ''}`
    }

    default: {
      return `Left model ${target} unchanged`
    }
  }
}

function countsLine(counts: AIModelImportCounts): string {
  return `${counts.enabled} enabled, ${counts.disabled} disabled, ${counts.unchanged} unchanged, ${counts.failed} failed`
}

export function renderImportSummary(summary: ImportSummary): string {
  const table = renderKeyValueTable('Import summary', [
    ['Total', String(summary.total)],
    [
      'Models',
      countsLine({
        disabled: summary.disabled,
        enabled: summary.enabled,
        failed: summary.failed,
        unchanged: summary.unchanged,
      }),
    ],
  ])

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
