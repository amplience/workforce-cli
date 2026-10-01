import type {Extension, ExtensionVisibility} from '../../../types/extensions.js'
import type {Decision, ImporterDefinition, ImporterTransport} from '../importer.js'

/** An extension as read from an exported dependency file. */
export type ExtensionImportItem = {
  cmsHub?: {id: string; userPermissions?: string[]}
  description?: string
  icon?: null | string
  id?: string
  label: string
  url?: null | string
  visibility?: ExtensionVisibility
}

export type ExtensionCreateInput = {
  cmsHubId: string
  description: string
  icon: string
  label: string
  url: string
  visibility?: ExtensionVisibility
}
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
 * Importer for extensions — matched by label. An extension this hub does not own
 * is never created or updated, only referenced: a public extension (published by
 * another hub and installed on every hub under the same id), an extension owned
 * by another hub (organization-level or shared), or one the exporting user
 * lacked READ permission on (reported via its own `cmsHub.userPermissions`, or
 * pre-seeded into `globalExtensionIds` from an extension-instances file when
 * that's the only place carrying the signal).
 *
 * `globalExtensionIds` is shared with the extension-release importer and is
 * added to here, so releases of an extension reused by this stage are skipped
 * rather than updated (updating one needs a permission on the owning hub).
 */
export function createExtensionImporter(
  transport: ExtensionTransport,
  hubId: string,
  parse: (contents: string) => ExtensionImportItem[],
  globalExtensionIds: Set<string> = new Set(),
): ImporterDefinition<ExtensionImportItem, Extension, ExtensionCreateInput, ExtensionUpdateInput> {
  const markExternal = (...ids: Array<string | undefined>): void => {
    for (const id of ids) {
      if (id !== undefined) {
        globalExtensionIds.add(id)
      }
    }
  }

  const globalReason = 'managed externally - globally installed and available on every hub'

  const decide = (item: ExtensionImportItem, existing: Extension | undefined): Decision<Extension> => {
    if (item.id !== undefined && globalExtensionIds.has(item.id)) {
      return {
        existing: {id: item.id} as Extension,
        kind: 'reuse',
        reason: globalReason,
      }
    }

    // Present only on an export new enough to have queried it - an older export's
    // items simply lack the field, so they fall through to the checks below
    // rather than being misclassified as global.
    const permissions = item.cmsHub?.userPermissions
    if (item.id !== undefined && permissions !== undefined && !permissions.includes('READ')) {
      markExternal(item.id)
      return {
        existing: {id: item.id} as Extension,
        kind: 'reuse',
        reason: globalReason,
      }
    }

    if (item.visibility === 'PUBLIC') {
      // A public extension has one record, shared by every hub under the same id,
      // so it resolves even when the target hub has no matching entry to reuse.
      const id = existing?.id ?? item.id
      if (id !== undefined) {
        markExternal(id, item.id)
        return {
          existing: {id} as Extension,
          kind: 'reuse',
          reason: globalReason,
        }
      }
    }

    if (existing === undefined) {
      return {kind: 'create'}
    }

    if (existing.cmsHub.id !== hubId) {
      markExternal(existing.id, item.id)
      return {
        existing,
        kind: 'reuse',
        reason: globalReason,
      }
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
      visibility: item.visibility,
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
