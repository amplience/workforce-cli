import {renderKeyValueTable} from '../../../lib/table.js'
import {ImportSummary} from './import.service.js'

export function renderImportSummary(summary: ImportSummary): string {
  const rows: Array<[string, string]> = [
    ['Total', String(summary.total)],
    ['Created', String(summary.created)],
    ['Updated', String(summary.updated)],
    ['Skipped', String(summary.skipped)],
    ['Failed', String(summary.failed)],
  ]

  return renderKeyValueTable('Import summary', rows)
}
