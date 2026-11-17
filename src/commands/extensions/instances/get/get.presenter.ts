import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {renderKeyValueTable} from '../../../../lib/table.js'

/**
 * Render an extension instance as a Name/Value table. Object-typed references are
 * shown by their id; the full `env` configuration is available via `--json`.
 */
export function renderExtensionInstance(instance: ExportedExtensionInstance): string {
  return renderKeyValueTable('Extension Instance', [
    ['ID', instance.id],
    ['Extension', instance.extension?.id ?? ''],
    ['Extension Release', instance.extensionRelease?.id ?? ''],
    ['Label', instance.label ?? ''],
    ['Description', instance.description ?? ''],
    ['Hub', instance.cmsHub?.id ?? ''],
    ['Organization', instance.organization?.id ?? ''],
    ['Created', instance.createdDate ?? ''],
    ['Updated', instance.updatedDate ?? ''],
  ])
}
