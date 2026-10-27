import type {ExtensionInstance} from '../../../types/extensions.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** An extension instance as read from an exported dependency file. */
export type InstanceImportItem = {
  description?: null | string
  env: unknown
  extension: {cmsHub?: {userPermissions?: string[]}; id: string}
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
 * An instance of an extension in `globalExtensionIds` references that extension and
 * its release by their stable ids, as they are installed on every hub and so are
 * never in the dependencies directory.
 */
export function createExtensionInstanceImporter(
  transport: InstanceTransport,
  hubId: string,
  parse: (contents: string) => InstanceImportItem[],
  globalExtensionIds: Set<string> = new Set(),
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
    reusesReference: (item, ref) =>
      globalExtensionIds.has(item.extension.id) &&
      ((ref.kind === 'extension' && ref.id === item.extension.id) ||
        (ref.kind === 'extension-release' && ref.id === item.extensionRelease.id)),
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toInstanceItem}

/**
 * Extension ids the exporting user could not read (`extension.cmsHub.userPermissions`
 * omits `READ`) — they are managed outside the source hub and installed on every
 * hub under the same id. The permission is only recorded on an instance's nested
 * extension, so it is collected here and shared with the extension and
 * extension-release importers, which must not create or update them.
 */
export function collectGlobalExtensionIds(items: InstanceImportItem[]): Set<string> {
  const external = new Set<string>()
  for (const {extension} of items) {
    if (extension?.id !== undefined && !(extension.cmsHub?.userPermissions ?? []).includes('READ')) {
      external.add(extension.id)
    }
  }

  return external
}
