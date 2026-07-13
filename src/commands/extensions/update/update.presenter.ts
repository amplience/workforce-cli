import type {Extension} from '../../../types/extensions.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/**
 * Render an updated extension as a Name/Value table. Object-typed properties are
 * shown by their identifying id; the full nested data is available via `--json`.
 */
export function renderUpdatedExtension(extension: Extension): string {
  return renderKeyValueTable('Extension', [
    ['ID', extension.id],
    ['Label', extension.label ?? ''],
    ['Description', extension.description ?? ''],
    ['URL', extension.url ?? ''],
    ['Icon', extension.icon ?? ''],
    ['Visibility', extension.visibility ?? ''],
    ['Hub', extension.cmsHub?.id ?? ''],
    ['Organization', extension.organization?.id ?? ''],
    ['Created', extension.createdDate ?? ''],
    ['Updated', extension.updatedDate ?? ''],
  ])
}
