import type {Extension, ExtensionVisibility} from '../../../types/extensions.js'
import type {Decision, ImporterDefinition, ImporterTransport} from '../importer.js'

/** An extension as read from an exported dependency file. */
export type ExtensionImportItem = {
  cmsHub?: {id: string}
  description?: string
  icon?: null | string
  id?: string
  label: string
  url?: null | string
  visibility?: ExtensionVisibility
}

export type ExtensionCreateInput = {cmsHubId: string; description: string; icon: string; label: string; url: string}
export type ExtensionUpdateInput = {
  description?: string
  icon?: string
  id: string
  label?: string
  url?: string
  visibility?: ExtensionVisibility
}
export type ExtensionTransport = ImporterTransport<Extension, ExtensionCreateInput, ExtensionUpdateInput>

function toItem(parsed: unknown, location: string): ExtensionImportItem {
  const data = parsed as ExtensionImportItem
  if (typeof data?.label !== 'string') {
    throw new TypeError(`${location} must contain a "label" string property`)
  }

  return data
}

/**
 * Importer for extensions — matched by label. An extension owned by another hub
 * (organization-level or shared) is reused as-is rather than updated. An
 * extension in `globalExtensionIds` is externally managed (the exporting user
 * lacked READ permission on the source hub); it is globally installed on every
 * hub, so its id is referenced as-is without creating or updating anything.
 */
export function createExtensionImporter(
  transport: ExtensionTransport,
  hubId: string,
  parse: (contents: string) => ExtensionImportItem[],
  globalExtensionIds: Set<string> = new Set(),
): ImporterDefinition<ExtensionImportItem, Extension, ExtensionCreateInput, ExtensionUpdateInput> {
  const decide = (item: ExtensionImportItem, existing: Extension | undefined): Decision<Extension> => {
    if (item.id !== undefined && globalExtensionIds.has(item.id)) {
      return {
        existing: {id: item.id} as Extension,
        kind: 'reuse',
        reason: 'managed externally - globally installed and available on every hub',
      }
    }

    if (existing === undefined) {
      return {kind: 'create'}
    }

    if (existing.cmsHub.id !== hubId) {
      return {existing, kind: 'reuse', reason: 'owned by another hub - used as-is'}
    }

    return {existing, kind: 'update'}
  }

  return {
    buildCreate: (item) => ({
      cmsHubId: hubId,
      description: item.description ?? '',
      icon: item.icon ?? '',
      label: item.label,
      url: item.url ?? '',
    }),
    buildUpdate: (item, existing) => ({
      description: item.description ?? undefined,
      icon: item.icon ?? undefined,
      id: existing.id,
      label: item.label,
      url: item.url ?? undefined,
      visibility: item.visibility,
    }),
    decide,
    existingKey: (entity) => entity.label,
    kind: 'extension',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toExtensionItem}
