import type {AIModel} from '../../../types/ai-models.js'

import {renderTable} from '../../../lib/table.js'

export function renderAIModels(models: AIModel[]): string {
  if (models.length === 0) return 'No AI models found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
      {label: 'Provider', width: 16},
      {label: 'Stage', width: 12},
      {label: 'Enabled', width: 9},
    ],
    models,
    (model) => [
      model.id,
      model.label ?? '',
      model.provider?.label ?? '',
      model.lifecycle?.stage ?? '',
      model.enabled ? 'Yes' : 'No',
    ],
  )
}
