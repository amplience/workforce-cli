import {countsLine, emptyCounts, tally} from '../../../lib/import/counts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {ImportResult, ImportSummary} from './import.service.js'

const DRY_RUN_PREFIX = '[dry run] '

export function buildImportSummary(results: ImportResult[], options: {dryRun: boolean}): ImportSummary {
  const counts = emptyCounts()
  for (const result of results) {
    tally(counts, result.action)
  }

  return {
    created: counts.created,
    dryRun: options.dryRun,
    failed: counts.failed,
    results,
    skipped: counts.skipped,
    total: results.length,
    updated: counts.updated,
  }
}

export function formatResultLines(result: ImportResult, dryRun: boolean): string[] {
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeWebhook(result)]
}

function describeWebhook(result: ImportResult): string {
  const target = `"${result.webhook.label}"`

  switch (result.action) {
    case 'created': {
      return `Created webhook ${target}`
    }

    case 'failed': {
      return `Failed to import webhook ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped webhook ${target}${skipDetail(result)}`
    }

    case 'updated': {
      return `Updated webhook ${target}`
    }

    default: {
      return `Imported webhook ${target}`
    }
  }
}

function skipDetail(result: ImportResult): string {
  switch (result.reason) {
    case 'duplicate-existing': {
      return ' (more than one webhook with this label exists on the hub)'
    }

    case 'duplicate-import': {
      return ' (appears more than once in the import file)'
    }

    default: {
      return ' (use --replace to overwrite)'
    }
  }
}

export function renderImportSummary(summary: ImportSummary): string {
  const table = renderKeyValueTable('Import summary', [
    ['Total', String(summary.total)],
    [
      'Webhooks',
      countsLine({
        created: summary.created,
        failed: summary.failed,
        skipped: summary.skipped,
        updated: summary.updated,
      }),
    ],
  ])

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
