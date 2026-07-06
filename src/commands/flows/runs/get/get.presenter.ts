import type {FlowRun} from '../../../../types/flows.js'

import {renderKeyValueTable} from '../../../../lib/table.js'

export function renderRun(run: FlowRun): string {
  return renderKeyValueTable('Run', [
    ['ID', run.id],
    ['Label', run.label ?? ''],
    ['Status', run.status ?? ''],
    ['Created', run.createdDate ?? ''],
    ['Updated', run.updatedDate ?? ''],
    ['Tags', (run.tags ?? []).join(', ')],
  ])
}
