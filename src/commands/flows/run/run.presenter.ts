import type {RunResult} from './run.service.js'

import {renderKeyValueTable} from '../../../lib/table.js'

export function renderRunResult(flowId: string, runId: string): string {
  return renderKeyValueTable('Flow run', [
    ['Flow ID', flowId],
    ['Run ID', runId],
  ])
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
