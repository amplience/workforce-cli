import type {FlowRun} from '../../../../types/flows.js'

import {renderTable} from '../../../../lib/table.js'

export function renderRuns(runs: FlowRun[]): string {
  if (runs.length === 0) return 'No flow runs found.'

  return renderTable(
    [
      {label: 'ID', width: 28},
      {label: 'Label', width: 24},
      {label: 'Status', width: 16},
      {label: 'Created', width: 26},
      {label: 'Updated', width: 26},
      {label: 'Tags', width: 20},
    ],
    runs,
    (run) => [
      run.id,
      run.label ?? '',
      run.status ?? '',
      run.createdDate ?? '',
      run.updatedDate ?? '',
      (run.tags ?? []).join(', '),
    ],
  )
}
