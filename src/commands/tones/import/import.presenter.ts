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
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeTone(result)]
}

function describeTone(result: ImportResult): string {
  const target = `"${result.tone.label}"`

  switch (result.action) {
    case 'created': {
      return `Created tone ${target}`
    }

    case 'failed': {
      return `Failed to import tone ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped tone ${target}${skipDetail(result)}`
    }

    case 'updated': {
      return `Updated tone ${target}`
    }

    default: {
      return `Imported tone ${target}`
    }
  }
}

function skipDetail(result: ImportResult): string {
  switch (result.reason) {
    case 'duplicate-existing': {
      return ' (more than one tone with this label exists on the hub)'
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
      'Tones',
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
