import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderKeyValueTable} from '../../../lib/table.js'

export function renderUpdatedCustomTemplate(template: CustomTemplate): string {
  const inputFieldNames = template.configuration.inputFields.map((field) => field.name).join(', ')

  return renderKeyValueTable('Custom template', [
    ['ID', template.id],
    ['Label', template.label],
    ['Description', template.description ?? ''],
    ['Category', template.category ?? ''],
    ['Status', template.status],
    ['Hub', template.cmsHub?.id ?? ''],
    ['Default model', template.defaultModel?.label ?? ''],
    ['Image URL', template.imageUrl ?? ''],
    ['Input fields', inputFieldNames],
    ['Instructions', template.configuration.instructions ?? ''],
    ['Created', template.createdDate],
  ])
}
