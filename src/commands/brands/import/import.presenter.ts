import {countsLine, emptyCounts, tally} from '../../../lib/import/counts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {BrandImportResult} from './import.service.js'

const DRY_RUN_PREFIX = '[dry run] '

export type BrandImportSummary = {
  created: number
  dryRun: boolean
  failed: number
  results: BrandImportResult[]
  skipped: number
  tonesCreated: number
  tonesUpdated: number
  total: number
  updated: number
}

export function buildImportSummary(
  results: BrandImportResult[],
  options: {dryRun: boolean; tonesCreated: number; tonesUpdated: number},
): BrandImportSummary {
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
    tonesCreated: options.tonesCreated,
    tonesUpdated: options.tonesUpdated,
    total: results.length,
    updated: counts.updated,
  }
}

export function formatResultLines(result: BrandImportResult, dryRun: boolean): string[] {
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeBrand(result)]
}

function describeBrand(result: BrandImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      return `Created brand ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    case 'failed': {
      return `Failed to import brand ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped brand ${target}${skipDetail(result)}`
    }

    case 'updated': {
      return `Updated brand ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    default: {
      return `Imported brand ${target}`
    }
  }
}

function skipDetail(result: BrandImportResult): string {
  switch (result.reason) {
    case 'duplicate-existing': {
      return ' (more than one brand with this label exists on the hub)'
    }

    case 'duplicate-import': {
      return ' (appears more than once in the import file)'
    }

    case 'tone-duplicate-existing': {
      return ' (its tone label matches more than one tone on the hub)'
    }

    case 'tone-duplicate-import': {
      return ' (its tone label refers to more than one tone in the import file)'
    }

    default: {
      return ''
    }
  }
}

export function renderImportSummary(summary: BrandImportSummary): string {
  const counts = {
    created: summary.created,
    failed: summary.failed,
    skipped: summary.skipped,
    updated: summary.updated,
  }

  const rows: Array<[string, string]> = [
    ['Total', String(summary.total)],
    ['Brands', countsLine(counts)],
  ]

  if (summary.tonesCreated > 0) {
    rows.push(['Tones created', String(summary.tonesCreated)])
  }

  if (summary.tonesUpdated > 0) {
    rows.push(['Tones updated', String(summary.tonesUpdated)])
  }

  const table = renderKeyValueTable('Import summary', rows)

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
