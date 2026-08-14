import type {ExtensionRelease} from '../../../../types/extensions.js'

import {renderTable} from '../../../../lib/table.js'

export function renderExtensionReleases(releases: ExtensionRelease[]): string {
  if (releases.length === 0) return 'No extension releases found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 20},
      {label: 'Draft', width: 8},
      {label: 'Deprecated', width: 12},
      {label: 'Latest', width: 8},
      {label: 'Created', width: 26},
      {label: 'Updated', width: 26},
    ],
    releases,
    (release) => [
      release.id,
      release.label ?? '',
      String(release.draft),
      String(release.deprecated),
      String(release.latest),
      release.createdDate ?? '',
      release.updatedDate ?? '',
    ],
  )
}
