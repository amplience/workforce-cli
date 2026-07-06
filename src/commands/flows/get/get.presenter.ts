import type {Flow} from '../../../types/flows.js'

import {renderKeyValueTable} from '../../../lib/table.js'

export function renderFlow(flow: Flow): string {
  return renderKeyValueTable('Flow', [
    ['ID', flow.id],
    ['Label', flow.label ?? ''],
    ['Description', flow.description ?? ''],
    ['Status', flow.status ?? ''],
    ['Created', flow.createdDate ?? ''],
    ['Updated', flow.updatedDate ?? ''],
    ['Last Run', flow.lastRunDate ?? ''],
  ])
}
