import type {ExtensionRelease, ExtensionReleaseSourceFile} from '../../../types/extensions.js'
import type {Decision, ExistingIndex, ImporterDefinition, ImporterTransport} from '../importer.js'

import {buildExistingIndex} from '../engine.js'
import {isDryRunPlaceholderId} from '../id-map.js'

/** An extension release as read from an exported dependency file. */
export type ReleaseImportItem = {
  deprecated?: boolean
  draft?: boolean
  extension: {cmsHub?: {userPermissions?: string[]}; id: string}
  id?: string
  label: string
  latest?: boolean
  releaseNotes?: null | string
  sourceFiles?: ExtensionReleaseSourceFile[]
}

export type ReleaseCreateInput = {
  // Not part of the create mutation itself (the API cannot create an already-deprecated
  // release) - read by the transport to issue a follow-up update after create.
  deprecated?: boolean
  draft?: boolean
  extensionId: string
  label: string
  latest?: boolean
  releaseNotes?: string
  sourceFiles: ExtensionReleaseSourceFile[]
}
export type ReleaseUpdateInput = {
  deprecated?: boolean
  draft?: boolean
  id: string
  label: string
  releaseNotes?: string
  sourceFiles?: ExtensionReleaseSourceFile[]
}
export type ReleaseTransport = ImporterTransport<ExtensionRelease, ReleaseCreateInput, ReleaseUpdateInput>

/** Releases are scoped to an extension, so the match key includes the (target) extension id. */
const releaseKey = (extensionId: string, label: string): string => `${extensionId}:${label}`

/**
 * A release whose exported extension records `cmsHub.userPermissions` without `READ`
 * belongs to a public extension this hub does not own. The permission is only present
 * on releases exported with it; when absent, ownership is decided by `globalExtensionIds`
 * instead. Kept distinct from the global set so a standalone release import (which has
 * no instances file to seed that set) can still skip public releases.
 */
function isExternalReleaseExtension(item: ReleaseImportItem): boolean {
  const {cmsHub} = item.extension
  return cmsHub !== undefined && !(cmsHub.userPermissions ?? []).includes('READ')
}

function toItem(parsed: unknown, location: string): ReleaseImportItem {
  const data = parsed as ReleaseImportItem
  if (typeof data?.label !== 'string' || typeof data?.extension?.id !== 'string') {
    throw new TypeError(`${location} must contain a "label" string and an "extension.id" string property`)
  }

  return data
}

/**
 * Importer for extension releases — matched by (extension id, label). Existing
 * releases have no hub-wide list, so they are loaded lazily per referenced
 * (already-remapped) target extension id. A release whose extension is in
 * `globalExtensionIds` (populated by the extension importer, which runs first) or
 * whose own exported `extension.cmsHub.userPermissions` omits `READ` belongs to an
 * extension this hub does not own (public, owned by another hub, or externally
 * managed). Its id is referenced as-is without any hub lookup or create/update,
 * because mutating it would need a permission on the owning hub. The per-release
 * permission check lets a standalone release import — which has no instances file
 * to seed `globalExtensionIds` — skip public releases too.
 */
export function createExtensionReleaseImporter(
  transport: ReleaseTransport,
  listReleases: (extensionId: string) => Promise<ExtensionRelease[]>,
  parse: (contents: string) => ReleaseImportItem[],
  globalExtensionIds: Set<string> = new Set(),
): ImporterDefinition<ReleaseImportItem, ExtensionRelease, ReleaseCreateInput, ReleaseUpdateInput> {
  async function loadExisting(items: ReleaseImportItem[]): Promise<ExistingIndex<ExtensionRelease>> {
    const extensionIds = [...new Set(items.map((item) => item.extension.id))].filter((id) => {
      // A placeholder id belongs to an extension "created" earlier in this dry
      // run, which does not exist on the target hub, so it can have no existing releases. A public
      // extension's releases are reused as-is, so are never listed either.
      if (globalExtensionIds.has(id) || isDryRunPlaceholderId(id)) {
        return false
      }

      return !items.some((item) => item.extension.id === id && isExternalReleaseExtension(item))
    })
    const releases: ExtensionRelease[] = []
    for (const extensionId of extensionIds) {
      try {
        // eslint-disable-next-line no-await-in-loop
        releases.push(...(await listReleases(extensionId)))
      } catch (error) {
        // Best-effort: an extension whose releases cannot be listed is treated as
        // having none (its releases are created rather than matched), so warn and
        // carry on rather than failing the whole import.
        const detail = error instanceof Error ? error.message : String(error)
        process.stderr.write(`Warning: Could not load existing releases for extension "${extensionId}" - ${detail}\n`)
      }
    }

    return buildExistingIndex(releases, (release) => releaseKey(release.extension.id, release.label))
  }

  const decide = (item: ReleaseImportItem, existing: ExtensionRelease | undefined): Decision<ExtensionRelease> => {
    if (globalExtensionIds.has(item.extension.id) || isExternalReleaseExtension(item)) {
      return {
        existing: {id: item.id} as ExtensionRelease,
        kind: 'reuse',
        reason: 'public extension - belongs to a globally installed extension',
      }
    }

    return existing === undefined ? {kind: 'create'} : {existing, kind: 'update'}
  }

  return {
    buildCreate: (item) => ({
      deprecated: item.deprecated,
      draft: item.draft,
      extensionId: item.extension.id,
      label: item.label,
      // The API rejects unsetting `latest`, so only ever set it, never clear it.
      ...(item.latest && {latest: true}),
      releaseNotes: item.releaseNotes ?? undefined,
      sourceFiles: item.sourceFiles ?? [],
    }),
    buildUpdate: (item, existing) => ({
      deprecated: item.deprecated,
      draft: item.draft,
      id: existing.id,
      label: item.label,
      ...(item.latest && {latest: true}),
      releaseNotes: item.releaseNotes ?? undefined,
      // The API only allows updating source files on a draft release, so gate on
      // the existing (target) release's draft state, not the import data.
      ...(existing.draft && item.sourceFiles !== undefined && {sourceFiles: item.sourceFiles}),
    }),
    decide,
    existingKey: (entity) => releaseKey(entity.extension.id, entity.label),
    kind: 'extension-release',
    label: (item) => item.label,
    loadExisting,
    matchKey: (item) => releaseKey(item.extension.id, item.label),
    parse,
    reusesReference: (item, ref) =>
      ref.kind === 'extension' &&
      ref.id === item.extension.id &&
      (globalExtensionIds.has(item.extension.id) || isExternalReleaseExtension(item)),
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toReleaseItem}
