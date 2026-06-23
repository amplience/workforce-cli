import {renderKeyValueTable} from '../../../lib/table.js'
import {UpdatedFlow} from './update.service.js'

export function renderUpdatedFlow(flow: UpdatedFlow): string {
  const rows: Array<[string, string]> = [['ID', flow.id]]

  if (flow.label !== undefined) {
    rows.push(['Label', flow.label])
  }

  if (flow.description !== undefined) {
    rows.push(['Description', flow.description])
  }

  return renderKeyValueTable('Flow', rows)
}
