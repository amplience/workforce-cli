import type {RunResult} from './run.service.js'

import {renderKeyValueTable} from '../../../lib/table.js'

export function renderRunResult(flowId: string, runId: string, status?: string): string {
  const rows: Array<[string, string]> = [
    ['Flow ID', flowId],
    ['Run ID', runId],
  ]

  if (status !== undefined) {
    rows.push(['Status', status])
  }

  return renderKeyValueTable('Flow run', rows)
}

export function renderRunSummary(results: RunResult[], outputPath: string): string {
  const succeeded = results.filter((result) => result.status === 'success').length
  const failed = results.length - succeeded

  return renderKeyValueTable('Flow run summary', [
    ['Total', String(results.length)],
    ['Succeeded', String(succeeded)],
    ['Failed', String(failed)],
    ['Output', outputPath],
  ])
}
