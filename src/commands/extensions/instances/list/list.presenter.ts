import type {ExtensionInstance} from '../../../../types/extensions.js'

import {renderTable} from '../../../../lib/table.js'

export function renderExtensionInstances(instances: ExtensionInstance[]): string {
  if (instances.length === 0) return 'No extension instances found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 20},
      {label: 'Extension', width: 28},
      {label: 'Release', width: 28},
      {label: 'Created', width: 26},
      {label: 'Updated', width: 26},
    ],
    instances,
    (instance) => [
      instance.id,
      instance.label ?? '',
      instance.extension?.id ?? '',
      instance.extensionRelease?.id ?? '',
      instance.createdDate ?? '',
      instance.updatedDate ?? '',
    ],
  )
}
