import type {ImportActionCounts} from '../../../types/import.js'

import {countsLine, emptyCounts, tally} from '../../../lib/import/counts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {TemplateImportResult} from './import.service.js'

const DRY_RUN_PREFIX = '[dry run] '

export type TemplateImportSummary = ImportActionCounts & {
  dryRun: boolean
  results: TemplateImportResult[]
  total: number
}

export function buildImportSummary(results: TemplateImportResult[], options: {dryRun: boolean}): TemplateImportSummary {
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

export function formatResultLines(result: TemplateImportResult, dryRun: boolean): string[] {
  return [(dryRun ? DRY_RUN_PREFIX : '') + describeTemplate(result)]
}

function describeTemplate(result: TemplateImportResult): string {
  const target = `"${result.label}"`

  switch (result.action) {
    case 'created': {
      return `Created template ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    case 'failed': {
      return `Failed to import template ${target}${result.error ? `: ${result.error}` : ''}`
    }

    case 'skipped': {
      return `Skipped template ${target}${skipDetail(result)}`
    }

    case 'updated': {
      return `Updated template ${target}${result.id === undefined ? '' : ` (${result.id})`}`
    }

    default: {
      return `Imported template ${target}`
    }
  }
}

function skipDetail(result: TemplateImportResult): string {
  switch (result.reason) {
    case 'duplicate-existing': {
      return ' (more than one template with this label exists on the hub)'
    }

    case 'duplicate-import': {
      return ' (appears more than once in the import file)'
    }

    default: {
      return ''
    }
  }
}

export function renderImportSummary(summary: TemplateImportSummary): string {
  const counts = {
    created: summary.created,
    failed: summary.failed,
    skipped: summary.skipped,
    updated: summary.updated,
  }

  const table = renderKeyValueTable('Import summary', [
    ['Total', String(summary.total)],
    ['Templates', countsLine(counts)],
  ])

  if (summary.dryRun) {
    return `${table}\nDry run — no changes were made. Re-run without --dry-run to apply.`
  }

  return table
}
