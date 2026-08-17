import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderTable} from '../../../lib/table.js'
import {isHubSpecificTemplate} from '../custom-templates.service.js'

export function renderCustomTemplates(templates: CustomTemplate[], hubId: string): string {
  if (templates.length === 0) return 'No custom templates found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
      {label: 'Category', width: 18},
      {label: 'Scope', width: 8},
      {label: 'Model', width: 18},
      {label: 'Created', width: 26},
    ],
    templates,
    (template) => [
      template.id,
      template.label,
      template.category ?? '',
      isHubSpecificTemplate(template, hubId) ? 'Hub' : 'Global',
      template.defaultModel?.label ?? '',
      template.createdDate,
    ],
  )
}
