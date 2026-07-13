import type {ExtensionRelease} from '../../../../types/extensions.js'

import {renderKeyValueTable} from '../../../../lib/table.js'

/**
 * Render an updated extension release as a Name/Value table. The `extension`
 * reference is shown by its id; the full nested data is available via `--json`.
 */
export function renderUpdatedExtensionRelease(release: ExtensionRelease): string {
  return renderKeyValueTable('Extension Release', [
    ['ID', release.id],
    ['Extension', release.extension?.id ?? ''],
    ['Label', release.label ?? ''],
    ['Release Notes', release.releaseNotes ?? ''],
    ['Draft', String(release.draft)],
    ['Deprecated', String(release.deprecated)],
    ['Latest', String(release.latest)],
    ['Created', release.createdDate ?? ''],
    ['Updated', release.updatedDate ?? ''],
  ])
}
