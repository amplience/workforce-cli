import type {
  DependencyImportOutcome,
  ExportedExtensionInstance,
  Extension,
  ExtensionInstance,
  ExtensionRelease,
  InstanceImportResult,
  PageInfo,
} from '../../../../types/extensions.js'

import {parseImportFile} from '../../../../lib/import/parse-import-file.js'
import {createExtension, fetchExtensions, updateExtension} from '../../extensions.service.js'
import {
  createExtensionRelease,
  fetchExtensionReleases,
  updateExtensionRelease,
} from '../../releases/releases.service.js'
import {createExtensionInstance, updateExtensionInstance} from '../instances.service.js'

export type ImportContext = {
  ambiguousExtensionLabels: Set<string>
  dryRun: boolean
  duplicateExistingInstanceLabels: Set<string>
  duplicateImportInstanceLabels: Set<string>
  existingExtensionsByLabel: Map<string, Extension>
  existingInstancesByLabel: Map<string, ExtensionInstance>
  extensionCache: Map<string, DependencyImportOutcome>
  hubId: string
  releaseCache: Map<string, DependencyImportOutcome>
  releasesByExtensionId: Map<string, Map<string, ExtensionRelease>>
  token: string
  withDependencies: boolean
}

export function createImportContext(options: {
  ambiguousExtensionLabels: Set<string>
  dryRun: boolean
  duplicateExistingInstanceLabels: Set<string>
  duplicateImportInstanceLabels: Set<string>
  existingExtensionsByLabel: Map<string, Extension>
  existingInstancesByLabel: Map<string, ExtensionInstance>
  hubId: string
  token: string
  withDependencies: boolean
}): ImportContext {
  return {
    ...options,
    extensionCache: new Map(),
    releaseCache: new Map(),
    releasesByExtensionId: new Map(),
  }
}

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

/** Labels shared by more than one instance in the list. */
export function findDuplicateInstanceLabels(instances: Array<{label: string}>): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const {label} of instances) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

/**
 * Extension labels referenced by more than one distinct extension id across the
 * instances. Instances legitimately share an extension (same label and id); a
 * label that maps to several ids is ambiguous, so those instances are skipped.
 */
export function findAmbiguousExtensionLabels(instances: ExportedExtensionInstance[]): Set<string> {
  const idsByLabel = new Map<string, Set<string>>()
  for (const {extension} of instances) {
    const ids = idsByLabel.get(extension.label) ?? new Set<string>()
    ids.add(extension.id)
    idsByLabel.set(extension.label, ids)
  }

  const ambiguous = new Set<string>()
  for (const [label, ids] of idsByLabel) {
    if (ids.size > 1) {
      ambiguous.add(label)
    }
  }

  return ambiguous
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

export async function importInstance(
  context: ImportContext,
  instance: ExportedExtensionInstance,
): Promise<InstanceImportResult> {
  if (context.duplicateImportInstanceLabels.has(instance.label)) {
    return {
      action: 'skipped',
      label: instance.label,
      reason: `unable to import - more than one instance with label "${instance.label}" in the import file`,
    }
  }

  if (context.duplicateExistingInstanceLabels.has(instance.label)) {
    return {
      action: 'skipped',
      label: instance.label,
      reason: `unable to import - more than one instance with label "${instance.label}" already exists on the hub`,
    }
  }

  // Extension ids are stable within a hub, so instances sharing an extension
  // carry the same label and id; a label with conflicting ids cannot be matched.
  if (context.ambiguousExtensionLabels.has(instance.extension.label)) {
    return {
      action: 'skipped',
      label: instance.label,
      reason: `extension "${instance.extension.label}" is referenced with conflicting ids in the import file`,
    }
  }

  if (!context.withDependencies) {
    if (context.existingInstancesByLabel.has(instance.label)) {
      // Instance exists — update mutable fields only; don't change the extension/release.
      return upsertInstance({
        context,
        extensionId: instance.extension.id,
        instance,
        result: {action: 'skipped', label: instance.label},
      })
    }

    // New instance — match extension and release by label in the target hub.
    const targetExtension = context.existingExtensionsByLabel.get(instance.extension.label)

    if (targetExtension === undefined) {
      return {
        action: 'skipped',
        label: instance.label,
        reason: `extension "${instance.extension.label}" not found in target hub — run with --with-dependencies to create missing extensions`,
      }
    }

    const releasesByLabel = await fetchReleasesByLabel(context, targetExtension.id)
    const targetRelease = releasesByLabel.get(instance.extensionRelease.label)

    if (targetRelease === undefined) {
      return {
        action: 'skipped',
        label: instance.label,
        reason: `release "${instance.extensionRelease.label}" not found on extension "${instance.extension.label}" in target hub — run with --with-dependencies to create missing releases`,
      }
    }

    return upsertInstance({
      context,
      extensionId: targetExtension.id,
      instance,
      releaseId: targetRelease.id,
      result: {action: 'skipped', label: instance.label},
    })
  }

  const {extensionId, extensionOutcome, releaseId, releaseOutcome} = await resolveDependencies(context, instance)

  return upsertInstance({
    context,
    extensionId,
    instance,
    releaseId,
    result: {
      action: 'skipped',
      extension: extensionOutcome,
      extensionLabel: instance.extension.label,
      label: instance.label,
      release: releaseOutcome,
      releaseLabel: instance.extensionRelease.label,
    },
  })
}

type ResolvedDependencies = {
  extensionId: string
  extensionOutcome: DependencyImportOutcome
  releaseId: string | undefined
  releaseOutcome: DependencyImportOutcome
}

async function resolveDependencies(
  context: ImportContext,
  instance: ExportedExtensionInstance,
): Promise<ResolvedDependencies> {
  const canManage = instance.extension.cmsHub.userPermissions.includes('READ')
  const extensionOutcome = await resolveExtension(context, instance, canManage)
  const extensionId = extensionOutcome.id ?? instance.extension.id
  const releaseOutcome = await resolveRelease(context, instance, extensionOutcome, canManage)

  return {
    extensionId,
    extensionOutcome,
    releaseId: releaseOutcome.id ?? instance.extensionRelease.id,
    releaseOutcome,
  }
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

function resolveExtension(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  canManage: boolean,
): Promise<DependencyImportOutcome> {
  return getOrCompute(context.extensionCache, instance.extension.id, () =>
    computeExtensionOutcome(context, instance, canManage),
  )
}

async function computeExtensionOutcome(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  canManage: boolean,
): Promise<DependencyImportOutcome> {
  const {extension} = instance

  if (!canManage) {
    // No READ permission — cannot match by label; fall back to the exported extension id.
    return {action: 'skipped', id: extension.id, reason: 'no action required - externally managed extension'}
  }

  // Extension ids are not stable across hubs, so match on the label instead.
  const existing = context.existingExtensionsByLabel.get(extension.label)

  if (existing === undefined) {
    if (context.dryRun) {
      return {action: 'created'}
    }

    const created = await createExtension(context.token, {
      cmsHubId: context.hubId,
      description: extension.description,
      icon: extension.icon ?? '',
      label: extension.label,
      url: extension.url ?? '',
    })
    return {action: 'created', id: created.id}
  }

  if (existing.cmsHub.id !== context.hubId) {
    // Shared or organization-level extension owned by another hub — use as-is.
    return {action: 'none', id: existing.id}
  }

  if (context.dryRun) {
    return {action: 'updated', id: existing.id}
  }

  await updateExtension(context.token, {
    description: extension.description,
    icon: extension.icon ?? undefined,
    id: existing.id,
    label: extension.label,
    url: extension.url ?? undefined,
    visibility: extension.visibility,
  })
  return {action: 'updated', id: existing.id}
}

function resolveRelease(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  extensionOutcome: DependencyImportOutcome,
  canManage: boolean,
): Promise<DependencyImportOutcome> {
  const targetExtensionId = extensionOutcome.id ?? instance.extension.id
  const cacheKey = `${targetExtensionId}:${instance.extensionRelease.label}`

  // No READ permission — cannot match release by label; skip and link the exported release id as-is.
  return getOrCompute(context.releaseCache, cacheKey, async () =>
    canManage
      ? computeReleaseOutcome(context, instance, extensionOutcome, targetExtensionId)
      : {action: 'skipped', reason: 'no action required - externally managed extension'},
  )
}

function fetchReleasesByLabel(context: ImportContext, extensionId: string): Promise<Map<string, ExtensionRelease>> {
  return getOrCompute(context.releasesByExtensionId, extensionId, () =>
    paginateAllByLabel(async (after) => {
      const page = await fetchExtensionReleases(context.token, extensionId, {after, first: 50})
      return {items: page.releases, pageInfo: page.pageInfo}
    }),
  )
}

async function computeReleaseOutcome(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  extensionOutcome: DependencyImportOutcome,
  targetExtensionId: string,
): Promise<DependencyImportOutcome> {
  const {extensionRelease} = instance

  // A brand new extension cannot already have this release, so it must be
  // created rather than updated.
  if (extensionOutcome.action === 'created') {
    return createRelease(context, instance, targetExtensionId)
  }

  const releasesByLabel = await fetchReleasesByLabel(context, targetExtensionId)
  const existing = releasesByLabel.get(extensionRelease.label)

  if (existing === undefined) {
    return createRelease(context, instance, targetExtensionId)
  }

  if (context.dryRun) {
    return {action: 'updated', id: existing.id}
  }

  await updateExtensionRelease(context.token, {
    draft: extensionRelease.draft,
    id: existing.id,
    label: extensionRelease.label,
    ...(extensionRelease.latest && {latest: true}),
    releaseNotes: extensionRelease.releaseNotes ?? undefined,
    ...(existing.draft && extensionRelease.sourceFiles !== undefined && {sourceFiles: extensionRelease.sourceFiles}),
  })
  return {action: 'updated', id: existing.id}
}

async function createRelease(
  context: ImportContext,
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

  if (context.dryRun) {
    return {action: 'created'}
  }

  const created = await createExtensionRelease(context.token, {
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
async function upsertInstance(options: {
  context: ImportContext
  extensionId: string
  instance: ExportedExtensionInstance
  releaseId?: string
  result: InstanceImportResult
}): Promise<InstanceImportResult> {
  const {context, extensionId, instance, releaseId, result} = options
  const existing = context.existingInstancesByLabel.get(instance.label)
  const description = instance.description ?? undefined

  try {
    if (existing !== undefined) {
      if (!context.dryRun) {
        await updateExtensionInstance(context.token, {
          description,
          env: instance.env,
          ...(releaseId !== undefined && {extensionReleaseId: releaseId}),
          id: existing.id,
          label: instance.label,
        })
      }

      return {...result, action: 'updated', id: existing.id}
    }

    if (context.dryRun) {
      return {...result, action: 'created'}
    }

    const created = await createExtensionInstance(context.token, {
      cmsHubId: context.hubId,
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
