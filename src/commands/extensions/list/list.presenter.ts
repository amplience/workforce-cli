import type {Extension} from '../../../types/extensions.js'

import {renderTable} from '../../../lib/table.js'

export function renderExtensions(extensions: Extension[]): string {
  if (extensions.length === 0) return 'No extensions found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
      {label: 'Visibility', width: 12},
      {label: 'URL', width: 30},
      {label: 'Created', width: 26},
      {label: 'Updated', width: 26},
    ],
    extensions,
    (extension) => [
      extension.id,
      extension.label ?? '',
      extension.visibility ?? '',
      extension.url ?? '',
      extension.createdDate ?? '',
      extension.updatedDate ?? '',
    ],
  )
}
