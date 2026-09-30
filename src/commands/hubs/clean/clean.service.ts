import type {EntityKind, EntityRef} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'
import type {AIModel} from '../../../types/ai-models.js'
import type {Audience} from '../../../types/audiences.js'
import type {Brand} from '../../../types/brands.js'
import type {CustomTemplate} from '../../../types/custom-templates.js'
import type {ExportedExtensionInstance, Extension, ExtensionRelease} from '../../../types/extensions.js'
import type {Flow} from '../../../types/flows.js'
import type {Tone} from '../../../types/tones.js'
import type {ExportedWebhookListener} from '../../../types/webhooks.js'
import type {Snapshotter} from '../../shared/backup.service.js'

import {deleteAudience} from '../../audiences/delete/delete.service.js'
import {deleteBrand} from '../../brands/delete/delete.service.js'
import {isHubSpecificTemplate} from '../../custom-templates/custom-templates.service.js'
import {deleteCustomTemplate} from '../../custom-templates/delete/delete.service.js'
import {deleteExtension} from '../../extensions/delete/delete.service.js'
import {deleteExtensionInstance} from '../../extensions/instances/delete/delete.service.js'
import {deleteContentFlow} from '../../flows/delete/delete.service.js'
import {setContentFlowStatus} from '../../flows/flows.service.js'
import {deleteContentGenerationTone} from '../../tones/delete/delete.service.js'
import {deleteWebhookListener} from '../../webhooks/webhooks.service.js'

/** Kinds `hubs clean` deletes directly. Excludes `ai-model` (never deleted, only enabled) and `extension-release` (never deleted directly — cascade-deleted with its extension, only backed up). */
export type DeletableKind = Exclude<EntityKind, 'ai-model' | 'extension-release'>

/** Dependants before the entities they reference, so nothing is deleted while still in use. */
export const DELETION_ORDER: readonly DeletableKind[] = [
  'flow',
  'extension-instance',
  'extension',
  'webhook',
  'custom-template',
  'brand',
  'tone',
  'audience',
]

export type CleanEntity = {id: string; label?: string; status?: string}

export type CleanTargets = {
  deletions: Record<DeletableKind, CleanEntity[]>
  modelsAlreadyEnabled: AIModel[]
  modelsToEnable: AIModel[]
  /** Releases owned by a to-be-deleted extension — never deleted directly, only backed up (they're cascade-deleted with their extension). */
  releases: CleanEntity[]
}

function entriesOf<T>(collection: DependencyCollection, kind: EntityKind): T[] {
  return [...(collection.get(kind)?.values() ?? [])] as T[]
}

/**
 * Work out what `hubs clean` should remove from the hub, and which ai-models it
 * should enable. Excludes globally-managed entities: an extension (and its
 * releases) owned by another hub, and a public custom template installed on
 * every hub, are left alone since the hub only references them rather than
 * owning them. Releases are never deleted directly — they are silently
 * cascade-deleted with their extension — but are still collected here so the
 * backup can capture them before that happens.
 */
export function collectCleanTargets(collection: DependencyCollection, hubId: string): CleanTargets {
  const extensions = entriesOf<Extension>(collection, 'extension').filter((extension) => extension.cmsHub.id === hubId)

  const ownedExtensionIds = new Set(extensions.map((extension) => extension.id))

  const releases = entriesOf<ExtensionRelease>(collection, 'extension-release')
    .filter((release) => ownedExtensionIds.has(release.extension.id))
    .map((release) => ({id: release.id, label: release.label}))

  const customTemplates = entriesOf<CustomTemplate>(collection, 'custom-template').filter((template) =>
    isHubSpecificTemplate(template, hubId),
  )

  const models = entriesOf<AIModel>(collection, 'ai-model')

  return {
    deletions: {
      audience: entriesOf<Audience>(collection, 'audience'),
      brand: entriesOf<Brand>(collection, 'brand'),
      'custom-template': customTemplates,
      extension: extensions,
      'extension-instance': entriesOf<ExportedExtensionInstance>(collection, 'extension-instance'),
      flow: entriesOf<Flow>(collection, 'flow'),
      tone: entriesOf<Tone>(collection, 'tone'),
      webhook: entriesOf<ExportedWebhookListener>(collection, 'webhook'),
    },
    modelsAlreadyEnabled: models.filter((model) => model.enabled),
    modelsToEnable: models.filter((model) => !model.enabled),
    releases,
  }
}

/** Delete one entity of `kind`. A flow must be disabled first — the API refuses to delete an enabled one. */
export async function deleteEntity(token: string, kind: DeletableKind, entity: CleanEntity): Promise<boolean> {
  if (kind === 'flow') {
    if (entity.status !== 'DISABLED') {
      await setContentFlowStatus(token, entity.id, 'DISABLED')
    }

    return deleteContentFlow(token, entity.id)
  }

  switch (kind) {
    case 'audience': {
      return deleteAudience(token, entity.id)
    }

    case 'brand': {
      return deleteBrand(token, entity.id)
    }

    case 'custom-template': {
      return deleteCustomTemplate(token, entity.id)
    }

    case 'extension': {
      return deleteExtension(token, entity.id)
    }

    case 'extension-instance': {
      return deleteExtensionInstance(token, entity.id)
    }

    case 'tone': {
      return deleteContentGenerationTone(token, entity.id)
    }

    case 'webhook': {
      return deleteWebhookListener(token, entity.id)
    }
  }
}

/** A `Snapshotter` that serves entities from an already-fetched hub-wide collection, never re-fetching. */
export function createCollectionSnapshotter(collection: DependencyCollection): Snapshotter {
  return async (refs, onProgress) => {
    const result: DependencyCollection = new Map()
    const missing: EntityRef[] = []

    for (const [index, ref] of refs.entries()) {
      onProgress?.({index, ref, total: refs.length})

      const entity = collection.get(ref.kind)?.get(ref.id)
      if (entity === undefined) {
        missing.push(ref)
        continue
      }

      let byId = result.get(ref.kind)
      if (byId === undefined) {
        byId = new Map()
        result.set(ref.kind, byId)
      }

      byId.set(ref.id, entity)
    }

    return {collection: result, missing}
  }
}
