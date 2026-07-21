import type {
  DependencyImportOutcome,
  ExportedExtensionInstance,
  Extension,
  ExtensionInstance,
  ExtensionRelease,
  InstanceImportResult,
} from '../../../../types/extensions.js'

import {createExtension, fetchExtensions, updateExtension} from '../../extensions.service.js'
import {
  createExtensionRelease,
  fetchExtensionReleases,
  updateExtensionRelease,
} from '../../releases/releases.service.js'
import {createExtensionInstance, updateExtensionInstance} from '../instances.service.js'

export type ImportContext = {
  dryRun: boolean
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
  dryRun: boolean
  existingExtensionsByLabel: Map<string, Extension>
  existingInstancesByLabel: Map<string, ExtensionInstance>
  hubId: string
  token: string
  withDependencies: boolean
}): ImportContext {
  return {
    dryRun: options.dryRun,
    existingExtensionsByLabel: options.existingExtensionsByLabel,
    existingInstancesByLabel: options.existingInstancesByLabel,
    extensionCache: new Map(),
    hubId: options.hubId,
    releaseCache: new Map(),
    releasesByExtensionId: new Map(),
    token: options.token,
    withDependencies: options.withDependencies,
  }
}

/**
 * Extension ids are not stable across hubs — label is the match key.
 * When two extensions share a label the first one wins.
 */
export async function fetchExtensionsByLabel(token: string, hubId: string): Promise<Map<string, Extension>> {
  const byLabel = new Map<string, Extension>()
  let after: string | undefined
  let hasNextPage = true

  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensions(token, hubId, {after, first: 50})
    for (const extension of page.extensions) {
      if (!byLabel.has(extension.label)) {
        byLabel.set(extension.label, extension)
      }
    }

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
  }

  return byLabel
}

export function parseInstances(contents: string): ExportedExtensionInstance[] {
  const trimmed = contents.trim()

  if (trimmed.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error('File is not valid JSON')
    }

    if (!Array.isArray(parsed)) {
      throw new TypeError('File must contain a JSON array of extension instances')
    }

    return parsed.map((entry, index) => toInstance(entry, `Item ${index + 1}`))
  }

  const lines = trimmed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  return lines.map((line, index) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      throw new Error(`Line ${index + 1} is not valid JSON`)
    }

    return toInstance(parsed, `Line ${index + 1}`)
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

export async function importInstance(
  context: ImportContext,
  instance: ExportedExtensionInstance,
): Promise<InstanceImportResult> {
  const result: InstanceImportResult = {action: 'skipped', label: instance.label}

  let extensionId = instance.extension.id
  let releaseId: string | undefined = instance.extensionRelease.id

  if (context.withDependencies) {
    const canManage = instance.extension.cmsHub.userPermissions.includes('READ')

    const extensionOutcome = await resolveExtension(context, instance, canManage)
    result.extension = extensionOutcome
    if (extensionOutcome.id !== undefined) {
      extensionId = extensionOutcome.id
    }

    if (canManage) {
      const releaseOutcome = await resolveRelease(context, instance, extensionOutcome)
      result.release = releaseOutcome
      releaseId = releaseOutcome.id ?? releaseId
    } else {
      result.release = {action: 'skipped', reason: 'missing READ permission on extension'}
    }
  }

  return upsertInstance({context, extensionId, instance, releaseId, result})
}

async function resolveExtension(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  canManage: boolean,
): Promise<DependencyImportOutcome> {
  const exportedId = instance.extension.id
  const cached = context.extensionCache.get(exportedId)
  if (cached !== undefined) {
    return cached
  }

  const outcome = await computeExtensionOutcome(context, instance, canManage)
  context.extensionCache.set(exportedId, outcome)
  return outcome
}

async function computeExtensionOutcome(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  canManage: boolean,
): Promise<DependencyImportOutcome> {
  const {extension} = instance

  if (!canManage) {
    // No READ permission — cannot match by label; fall back to the exported extension id.
    return {action: 'skipped', id: extension.id, reason: 'missing READ permission on extension'}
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

async function resolveRelease(
  context: ImportContext,
  instance: ExportedExtensionInstance,
  extensionOutcome: DependencyImportOutcome,
): Promise<DependencyImportOutcome> {
  const targetExtensionId = extensionOutcome.id ?? instance.extension.id
  const cacheKey = `${targetExtensionId}:${instance.extensionRelease.label}`

  const cached = context.releaseCache.get(cacheKey)
  if (cached !== undefined) {
    return cached
  }

  const outcome = await computeReleaseOutcome(context, instance, extensionOutcome, targetExtensionId)
  context.releaseCache.set(cacheKey, outcome)
  return outcome
}

async function getReleasesByLabel(context: ImportContext, extensionId: string): Promise<Map<string, ExtensionRelease>> {
  const cached = context.releasesByExtensionId.get(extensionId)
  if (cached !== undefined) {
    return cached
  }

  const byLabel = new Map<string, ExtensionRelease>()
  let after: string | undefined
  let hasNextPage = true

  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensionReleases(context.token, extensionId, {after, first: 50})
    for (const release of page.releases) {
      if (!byLabel.has(release.label)) {
        byLabel.set(release.label, release)
      }
    }

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
  }

  context.releasesByExtensionId.set(extensionId, byLabel)
  return byLabel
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

  const releasesByLabel = await getReleasesByLabel(context, targetExtensionId)
  const existing = releasesByLabel.get(extensionRelease.label)

  if (existing === undefined) {
    return createRelease(context, instance, targetExtensionId)
  }

  if (existing.draft === false) {
    return {
      action: 'skipped',
      id: existing.id,
      reason: 'release is published and cannot be updated',
    }
  }

  if (context.dryRun) {
    return {action: 'updated', id: existing.id}
  }

  await updateExtensionRelease(context.token, {
    draft: extensionRelease.draft,
    id: existing.id,
    label: extensionRelease.label,
    releaseNotes: extensionRelease.releaseNotes ?? undefined,
    ...(extensionRelease.sourceFiles !== undefined && {sourceFiles: extensionRelease.sourceFiles}),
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
  releaseId: string | undefined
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
