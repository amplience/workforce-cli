import {countsLine, emptyCounts, tally} from '../../../lib/import/counts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {ImportResult, ImportSummary} from './import.service.js'

export function buildImportSummary(results: ImportResult[]): ImportSummary {
  const counts = emptyCounts()
  for (const result of results) {
    tally(counts, result.action)
  }

  return {
    created: counts.created,
    failed: counts.failed,
    results,
    skipped: counts.skipped,
    total: results.length,
    updated: counts.updated,
  }
}

export function formatResultLines(result: ImportResult): string[] {
  return [describeTone(result)]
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
      return `Skipped tone ${target} (use --replace to overwrite)`
    }

    case 'updated': {
      return `Updated tone ${target}`
    }

    default: {
      return `Imported tone ${target}`
    }
  }
}

export function renderImportSummary(summary: ImportSummary): string {
  return renderKeyValueTable('Import summary', [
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
}
