import type {Flow} from '../../../types/flows.js'

import {renderTable} from '../../../lib/table.js'

export function renderFlows(flows: Flow[]): string {
  if (flows.length === 0) return 'No flows found.'

  return renderTable(
    [
      {label: 'ID', width: 28},
      {label: 'Label', width: 24},
      {label: 'Status', width: 14},
      {label: 'Created', width: 26},
      {label: 'Last Run', width: 26},
      {label: 'Updated', width: 26},
    ],
    flows,
    (flow) => [
      flow.id,
      flow.label ?? '',
      flow.status ?? '',
      flow.createdDate ?? '',
      flow.lastRunDate ?? '',
      flow.updatedDate ?? '',
    ],
  )
}
