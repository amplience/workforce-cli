import {renderKeyValueTable} from '../../../lib/table.js'
import {CreatedFlow} from './create.service.js'

export function renderCreatedFlow(flow: CreatedFlow): string {
  const rows: Array<[string, string]> = [['ID', flow.id]]

  if (flow.label !== undefined) {
    rows.push(['Label', flow.label])
  }

  if (flow.description !== undefined) {
    rows.push(['Description', flow.description])
  }

  return renderKeyValueTable('Flow', rows)
}
