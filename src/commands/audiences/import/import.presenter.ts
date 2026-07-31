import {countsLine, emptyCounts, tally} from '../../../lib/import/counts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {AudienceImportResult} from './import.service.js'

const DRY_RUN_PREFIX = '[dry run] '

export type AudienceImportSummary = {
  created: number
  dryRun: boolean
  failed: number
  results: AudienceImportResult[]
  skipped: number
  total: number
  updated: number
}

export function buildImportSummary(results: AudienceImportResult[], options: {dryRun: boolean}): AudienceImportSummary {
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

export function formatResultLines(result: AudienceImportResult, dryRun: boolean): string[] {
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeAudience(result)]
}

function describeAudience(result: AudienceImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      return `Created audience ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    case 'failed': {
      return `Failed to import audience ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped audience ${target}${skipDetail(result)}`
    }

    case 'updated': {
      return `Updated audience ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    default: {
      return `Imported audience ${target}`
    }
  }
}

function skipDetail(result: AudienceImportResult): string {
  switch (result.reason) {
    case 'duplicate-existing': {
      return ' (more than one audience with this label exists on the hub)'
    }

    case 'duplicate-import': {
      return ' (appears more than once in the import file)'
    }

    default: {
      return ''
    }
  }
}

export function renderImportSummary(summary: AudienceImportSummary): string {
  const counts = {
    created: summary.created,
    failed: summary.failed,
    skipped: summary.skipped,
    updated: summary.updated,
  }

  const table = renderKeyValueTable('Import summary', [
    ['Total', String(summary.total)],
    ['Audiences', countsLine(counts)],
  ])

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
