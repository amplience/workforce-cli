import type {ExtensionRelease, ExtensionReleaseSourceFile} from '../../../types/extensions.js'
import type {Decision, ExistingIndex, ImporterDefinition, ImporterTransport} from '../importer.js'

import {buildExistingIndex} from '../engine.js'

/** An extension release as read from an exported dependency file. */
export type ReleaseImportItem = {
  draft?: boolean
  extension: {id: string}
  id?: string
  label: string
  latest?: boolean
  releaseNotes?: null | string
  sourceFiles?: ExtensionReleaseSourceFile[]
}

export type ReleaseCreateInput = {
  draft?: boolean
  extensionId: string
  label: string
  latest?: boolean
  releaseNotes?: string
  sourceFiles: ExtensionReleaseSourceFile[]
}
export type ReleaseUpdateInput = {
  draft?: boolean
  id: string
  label: string
  releaseNotes?: string
  sourceFiles?: ExtensionReleaseSourceFile[]
}
export type ReleaseTransport = ImporterTransport<ExtensionRelease, ReleaseCreateInput, ReleaseUpdateInput>

/** Releases are scoped to an extension, so the match key includes the (target) extension id. */
const releaseKey = (extensionId: string, label: string): string => `${extensionId}:${label}`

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
 * `globalExtensionIds` belongs to an externally-managed extension; it is
 * globally installed, so its id is referenced as-is without any hub lookup or
 * create/update.
 */
export function createExtensionReleaseImporter(
  transport: ReleaseTransport,
  listReleases: (extensionId: string) => Promise<ExtensionRelease[]>,
  parse: (contents: string) => ReleaseImportItem[],
  globalExtensionIds: Set<string> = new Set(),
): ImporterDefinition<ReleaseImportItem, ExtensionRelease, ReleaseCreateInput, ReleaseUpdateInput> {
  async function loadExisting(items: ReleaseImportItem[]): Promise<ExistingIndex<ExtensionRelease>> {
    const extensionIds = [...new Set(items.map((item) => item.extension.id))].filter(
      (id) => !globalExtensionIds.has(id),
    )
    const releases: ExtensionRelease[] = []
    for (const extensionId of extensionIds) {
      // eslint-disable-next-line no-await-in-loop
      releases.push(...(await listReleases(extensionId)))
    }

    return buildExistingIndex(releases, (release) => releaseKey(release.extension.id, release.label))
  }

  const decide = (item: ReleaseImportItem, existing: ExtensionRelease | undefined): Decision<ExtensionRelease> => {
    if (globalExtensionIds.has(item.extension.id)) {
      return {
        existing: {id: item.id} as ExtensionRelease,
        kind: 'reuse',
        reason: 'managed externally - belongs to a globally installed extension',
      }
    }

    return existing === undefined ? {kind: 'create'} : {existing, kind: 'update'}
  }

  return {
    buildCreate: (item) => ({
      draft: item.draft,
      extensionId: item.extension.id,
      label: item.label,
      // The API rejects unsetting `latest`, so only ever set it, never clear it.
      ...(item.latest && {latest: true}),
      releaseNotes: item.releaseNotes ?? undefined,
      sourceFiles: item.sourceFiles ?? [],
    }),
    buildUpdate: (item, existing) => ({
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
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toReleaseItem}
