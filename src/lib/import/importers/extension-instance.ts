import type {ExtensionInstance} from '../../../types/extensions.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** An extension instance as read from an exported dependency file. */
export type InstanceImportItem = {
  description?: null | string
  env: unknown
  extension: {id: string}
  extensionRelease: {id: string}
  id?: string
  label: string
}

export type InstanceCreateInput = {
  cmsHubId: string
  description?: string
  env: unknown
  extensionId: string
  extensionReleaseId?: string
  label: string
}
export type InstanceUpdateInput = {
  description?: string
  env?: unknown
  extensionReleaseId?: string
  id: string
  label: string
}
export type InstanceTransport = ImporterTransport<ExtensionInstance, InstanceCreateInput, InstanceUpdateInput>

/**
 * Instance labels are only unique within a single extension — two instances of
 * different extensions can share a label (e.g. "v1.0.0"). The match key is
 * therefore scoped by the (remapped) `extension.id` so those are not treated as
 * duplicates of one another.
 */
const instanceKey = (extensionId: string, label: string): string => `${extensionId}:${label}`

function toItem(parsed: unknown, location: string): InstanceImportItem {
  const data = parsed as InstanceImportItem
  if (
    typeof data?.label !== 'string' ||
    typeof data?.extension?.id !== 'string' ||
    typeof data?.extensionRelease?.id !== 'string'
  ) {
    throw new TypeError(`${location} must contain "label", "extension.id" and "extensionRelease.id" properties`)
  }

  return data
}

/**
 * Importer for extension instances — matched by `extension.id` and label
 * together, since a label is only unique within its extension. The `extension.id`
 * and `extensionRelease.id` references are remapped by the orchestrator before the
 * payload is built; `env` (which may contain secret placeholders) is sent as-is.
 */
export function createExtensionInstanceImporter(
  transport: InstanceTransport,
  hubId: string,
  parse: (contents: string) => InstanceImportItem[],
): ImporterDefinition<InstanceImportItem, ExtensionInstance, InstanceCreateInput, InstanceUpdateInput> {
  return {
    buildCreate: (item) => ({
      cmsHubId: hubId,
      description: item.description ?? undefined,
      env: item.env,
      extensionId: item.extension.id,
      extensionReleaseId: item.extensionRelease.id,
      label: item.label,
    }),
    buildUpdate: (item, existing) => ({
      description: item.description ?? undefined,
      env: item.env,
      extensionReleaseId: item.extensionRelease.id,
      id: existing.id,
      label: item.label,
    }),
    existingKey: (entity) => instanceKey(entity.extension.id, entity.label),
    kind: 'extension-instance',
    label: (item) => item.label,
    matchKey: (item) => instanceKey(item.extension.id, item.label),
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toInstanceItem}
