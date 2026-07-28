import type {
  DependencyImportOutcome,
  ExportedExtensionInstance,
  Extension,
  ExtensionInstance,
  ExtensionRelease,
  InstanceImportResult,
  PageInfo,
} from '../../../../types/extensions.js'
import type {ExtensionMutations} from './import.mutations.js'

import {parseImportFile} from '../../../../lib/import/parse-import-file.js'
import {fetchExtensions} from '../../extensions.service.js'
import {fetchExtensionReleases} from '../../releases/releases.service.js'

async function paginateAllByLabel<T extends {label: string}>(
  fetchPage: (cursor: string | undefined) => Promise<{items: T[]; pageInfo: PageInfo}>,
): Promise<Map<string, T>> {
  const byLabel = new Map<string, T>()
  let after: string | undefined
  let hasNextPage = true

  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const {items, pageInfo} = await fetchPage(after)
    for (const item of items) {
      if (!byLabel.has(item.label)) {
        byLabel.set(item.label, item)
      }
    }

    hasNextPage = pageInfo.hasNextPage
    after = pageInfo.endCursor ?? undefined
  }

  return byLabel
}

/**
 * Extension ids are not stable across hubs — label is the match key.
 * When two extensions share a label the first one wins.
 */
export async function fetchExtensionsByLabel(token: string, hubId: string): Promise<Map<string, Extension>> {
  return paginateAllByLabel(async (after) => {
    const page = await fetchExtensions(token, hubId, {after, first: 50})
    return {items: page.extensions, pageInfo: page.pageInfo}
  })
}

export function parseInstances(contents: string): ExportedExtensionInstance[] {
  return parseImportFile(contents, toInstance, {
    arrayTypeError: 'File must contain a JSON array of extension instances',
  })
}

function toInstance(parsed: unknown, location: string): ExportedExtensionInstance {
  const data = parsed as Partial<ExportedExtensionInstance>

  if (typeof data?.label !== 'string') {
    throw new TypeError(`${location} must contain a "label" string property`)
  }

  if (typeof data.extension?.id !== 'string') {
    throw new TypeError(`${location} must contain an "extension.id" string property`)
  }

  if (typeof data.extensionRelease?.id !== 'string') {
    throw new TypeError(`${location} must contain an "extensionRelease.id" string property`)
  }

  return data as ExportedExtensionInstance
}

async function getOrCompute<K, V>(cache: Map<K, V>, key: K, compute: () => Promise<V>): Promise<V> {
  const cached = cache.get(key)
  if (cached !== undefined) {
    return cached
  }

  const value = await compute()
  cache.set(key, value)
  return value
}

export type InstanceImporterOptions = {
  existingExtensionsByLabel: Map<string, Extension>
  existingInstancesByLabel: Map<string, ExtensionInstance>
  hubId: string
  mutations: ExtensionMutations
  withDependencies: boolean
}

/**
 * Build an importer function for a single instance. The caches for extensions,
 * releases and release-by-label lookups live in the closure so they are shared
 * across all instances processed in a single import run.
 * The `withDependencies` strategy is selected once at factory time.
 */
export function createInstanceImporter(
  token: string,
  options: InstanceImporterOptions,
): (instance: ExportedExtensionInstance) => Promise<InstanceImportResult> {
  const {existingExtensionsByLabel, existingInstancesByLabel, hubId, mutations, withDependencies} = options

  const extensionCache = new Map<string, DependencyImportOutcome>()
  const releaseCache = new Map<string, DependencyImportOutcome>()
  const releasesByExtensionId = new Map<string, Map<string, ExtensionRelease>>()

  function fetchReleasesForExtension(extensionId: string): Promise<Map<string, ExtensionRelease>> {
    return getOrCompute(releasesByExtensionId, extensionId, () =>
      paginateAllByLabel(async (after) => {
        const page = await fetchExtensionReleases(token, extensionId, {after, first: 50})
        return {items: page.releases, pageInfo: page.pageInfo}
      }),
    )
  }

  async function computeExtensionOutcome(instance: ExportedExtensionInstance): Promise<DependencyImportOutcome> {
    const {extension} = instance
    const canManage = extension.cmsHub.userPermissions.includes('READ')

    if (!canManage) {
      return {action: 'skipped', id: extension.id, reason: 'missing READ permission on extension'}
    }

    const existing = existingExtensionsByLabel.get(extension.label)

    if (existing === undefined) {
      const created = await mutations.createExtension({
        cmsHubId: hubId,
        description: extension.description,
        icon: extension.icon ?? '',
        label: extension.label,
        url: extension.url ?? '',
      })
      return {action: 'created', id: created.id}
    }

    if (existing.cmsHub.id !== hubId) {
      return {action: 'none', id: existing.id}
    }

    await mutations.updateExtension({
      description: extension.description,
      icon: extension.icon ?? undefined,
      id: existing.id,
      label: extension.label,
      url: extension.url ?? undefined,
      visibility: extension.visibility,
    })
    return {action: 'updated', id: existing.id}
  }

  function resolveExtension(instance: ExportedExtensionInstance): Promise<DependencyImportOutcome> {
    return getOrCompute(extensionCache, instance.extension.id, () => computeExtensionOutcome(instance))
  }

  async function resolveRelease(
    instance: ExportedExtensionInstance,
    extensionOutcome: DependencyImportOutcome,
  ): Promise<DependencyImportOutcome> {
    const canManage = instance.extension.cmsHub.userPermissions.includes('READ')
    const targetExtensionId = extensionOutcome.id ?? instance.extension.id
    const cacheKey = `${targetExtensionId}:${instance.extensionRelease.label}`

    if (!canManage) {
      return getOrCompute(releaseCache, cacheKey, async () => ({
        action: 'skipped',
        reason: 'missing READ permission on extension',
      }))
    }

    return getOrCompute(releaseCache, cacheKey, () =>
      computeReleaseOutcome(instance, extensionOutcome, targetExtensionId),
    )
  }

  async function computeReleaseOutcome(
    instance: ExportedExtensionInstance,
    extensionOutcome: DependencyImportOutcome,
    targetExtensionId: string,
  ): Promise<DependencyImportOutcome> {
    const {extensionRelease} = instance

    // A brand new extension cannot already have this release, so it must be
    // created rather than updated.
    if (extensionOutcome.action === 'created') {
      return createReleaseOutcome(instance, targetExtensionId)
    }

    const releasesByLabel = await fetchReleasesForExtension(targetExtensionId)
    const existing = releasesByLabel.get(extensionRelease.label)

    if (existing === undefined) {
      return createReleaseOutcome(instance, targetExtensionId)
    }

    await mutations.updateRelease({
      draft: extensionRelease.draft,
      id: existing.id,
      label: extensionRelease.label,
      ...(extensionRelease.latest && {latest: true}),
      releaseNotes: extensionRelease.releaseNotes ?? undefined,
      ...(existing.draft && extensionRelease.sourceFiles !== undefined && {sourceFiles: extensionRelease.sourceFiles}),
    })
    return {action: 'updated', id: existing.id}
  }

  async function createReleaseOutcome(
    instance: ExportedExtensionInstance,
    targetExtensionId: string,
  ): Promise<DependencyImportOutcome> {
    const {extensionRelease} = instance

    if (extensionRelease.sourceFiles === undefined || extensionRelease.sourceFiles.length === 0) {
      return {
        action: 'skipped',
        reason: 'no source files in export — re-export with source files to create releases',
      }
    }

    const created = await mutations.createRelease({
      draft: extensionRelease.draft,
      extensionId: targetExtensionId,
      label: extensionRelease.label,
      ...(extensionRelease.latest && {latest: true}),
      releaseNotes: extensionRelease.releaseNotes ?? undefined,
      sourceFiles: extensionRelease.sourceFiles,
    })
    return {action: 'created', id: created.id}
  }

  // Failures are captured on the result rather than thrown so the import continues with remaining instances.
  async function upsertInstance(
    instance: ExportedExtensionInstance,
    extensionId: string,
    releaseId: string | undefined,
    result: InstanceImportResult,
  ): Promise<InstanceImportResult> {
    const existing = existingInstancesByLabel.get(instance.label)
    const description = instance.description ?? undefined

    try {
      if (existing !== undefined) {
        await mutations.updateInstance({
          description,
          env: instance.env,
          ...(releaseId !== undefined && {extensionReleaseId: releaseId}),
          id: existing.id,
          label: instance.label,
        })
        return {...result, action: 'updated', id: existing.id}
      }

      const created = await mutations.createInstance({
        cmsHubId: hubId,
        description,
        env: instance.env,
        extensionId,
        ...(releaseId !== undefined && {extensionReleaseId: releaseId}),
        label: instance.label,
      })
      return {...result, action: 'created', id: created.id}
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {...result, action: 'failed', error: message}
    }
  }

  async function importMatchingExisting(instance: ExportedExtensionInstance): Promise<InstanceImportResult> {
    if (existingInstancesByLabel.has(instance.label)) {
      return upsertInstance(instance, instance.extension.id, undefined, {action: 'skipped', label: instance.label})
    }

    const targetExtension = existingExtensionsByLabel.get(instance.extension.label)

    if (targetExtension === undefined) {
      return {
        action: 'skipped',
        label: instance.label,
        reason: `extension "${instance.extension.label}" not found in target hub — run with --with-dependencies to create missing extensions`,
      }
    }

    const releasesByLabel = await fetchReleasesForExtension(targetExtension.id)
    const targetRelease = releasesByLabel.get(instance.extensionRelease.label)

    if (targetRelease === undefined) {
      return {
        action: 'skipped',
        label: instance.label,
        reason: `release "${instance.extensionRelease.label}" not found on extension "${instance.extension.label}" in target hub — run with --with-dependencies to create missing releases`,
      }
    }

    return upsertInstance(instance, targetExtension.id, targetRelease.id, {action: 'skipped', label: instance.label})
  }

  async function importWithDependencies(instance: ExportedExtensionInstance): Promise<InstanceImportResult> {
    const extensionOutcome = await resolveExtension(instance)
    const extensionId = extensionOutcome.id ?? instance.extension.id
    const releaseOutcome = await resolveRelease(instance, extensionOutcome)

    return upsertInstance(instance, extensionId, releaseOutcome.id ?? instance.extensionRelease.id, {
      action: 'skipped',
      extension: extensionOutcome,
      extensionLabel: instance.extension.label,
      label: instance.label,
      release: releaseOutcome,
      releaseLabel: instance.extensionRelease.label,
    })
  }

  return withDependencies ? importWithDependencies : importMatchingExisting
}
