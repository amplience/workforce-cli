import type {Snapshotter} from '../../../lib/backup/import-record.js'
import type {EntityKind, EntityRef} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'
import type {AIModelConfig} from '../../../types/ai-models.js'
import type {CustomTemplate} from '../../../types/custom-templates.js'
import type {Extension, ExtensionInstance, ExtensionRelease} from '../../../types/extensions.js'

import {deleteAudience} from '../../audiences/delete/delete.service.js'
import {deleteBrand} from '../../brands/delete/delete.service.js'
import {deleteCustomTemplate} from '../../custom-templates/delete/delete.service.js'
import {deleteExtension} from '../../extensions/delete/delete.service.js'
import {deleteExtensionInstance} from '../../extensions/instances/delete/delete.service.js'
import {deleteExtensionRelease} from '../../extensions/releases/delete/delete.service.js'
import {deleteContentFlow} from '../../flows/delete/delete.service.js'
import {deleteContentGenerationTone} from '../../tones/delete/delete.service.js'
import {deleteWebhookListener} from '../../webhooks/webhooks.service.js'

/** One entity to remove (or, for ai-models, to re-enable) during a hub clean. */
export type CleanTarget = {
  id: string
  kind: EntityKind
  label: string
}

/** The full set of changes a clean will apply, computed before anything is touched. */
export type CleanPlan = {
  /** Entities to delete, in dependency order (dependants before their dependencies). */
  deletions: CleanTarget[]
  /** AI models currently disabled on the hub, to be re-enabled (they cannot be deleted). */
  modelsToEnable: CleanTarget[]
}

/** Delete dependants before the entities they reference, so no delete is rejected for being in use. */
const DELETION_ORDER: EntityKind[] = [
  'flow',
  'extension-instance',
  'extension-release',
  'extension',
  'webhook',
  'custom-template',
  'brand',
  'tone',
  'audience',
]

const DELETE_BY_KIND: Record<Exclude<EntityKind, 'ai-model'>, (token: string, id: string) => Promise<boolean>> = {
  audience: deleteAudience,
  brand: deleteBrand,
  'custom-template': deleteCustomTemplate,
  extension: deleteExtension,
  'extension-instance': deleteExtensionInstance,
  'extension-release': deleteExtensionRelease,
  flow: deleteContentFlow,
  tone: deleteContentGenerationTone,
  webhook: deleteWebhookListener,
}

/** A display label for an entity, falling back to its id when it has no label or name. */
function labelOf(entity: unknown, id: string): string {
  if (entity !== null && typeof entity === 'object') {
    const record = entity as Record<string, unknown>
    if (typeof record.label === 'string') return record.label
    if (typeof record.name === 'string') return record.name
  }

  return id
}

/**
 * Whether an entity of the given kind belongs to this hub and so may be deleted,
 * as opposed to a global/shared entity installed from elsewhere (which every hub
 * sees but none may remove). Kinds with no shared concept are always deletable.
 */
function isDeletable(kind: EntityKind, entity: unknown, hubId: string, hubOwnedExtensionIds: Set<string>): boolean {
  switch (kind) {
    case 'custom-template': {
      const template = entity as CustomTemplate
      return template.cmsHub !== null && template.cmsHub.id === hubId
    }

    case 'extension': {
      return (entity as Extension).cmsHub?.id === hubId
    }

    case 'extension-instance': {
      return (entity as ExtensionInstance).cmsHub?.id === hubId
    }

    case 'extension-release': {
      return hubOwnedExtensionIds.has((entity as ExtensionRelease).extension?.id)
    }

    default: {
      return true
    }
  }
}

/**
 * Work out what a clean would remove from an already-fetched hub, excluding
 * global/shared entities. AI models are never deleted; the disabled ones are
 * listed to be re-enabled so the hub is left with every model enabled.
 */
export function collectCleanTargets(collection: DependencyCollection, hubId: string): CleanPlan {
  const hubOwnedExtensionIds = new Set<string>()
  for (const [id, extension] of collection.get('extension') ?? []) {
    if ((extension as Extension).cmsHub?.id === hubId) {
      hubOwnedExtensionIds.add(id)
    }
  }

  const deletions: CleanTarget[] = []
  for (const kind of DELETION_ORDER) {
    for (const [id, entity] of collection.get(kind) ?? []) {
      if (isDeletable(kind, entity, hubId, hubOwnedExtensionIds)) {
        deletions.push({id, kind, label: labelOf(entity, id)})
      }
    }
  }

  const modelsToEnable: CleanTarget[] = []
  for (const [id, model] of collection.get('ai-model') ?? []) {
    if ((model as AIModelConfig).enabled === false) {
      modelsToEnable.push({id, kind: 'ai-model', label: labelOf(model, id)})
    }
  }

  return {deletions, modelsToEnable}
}

/** Delete one entity by kind, dispatching to that kind's delete service. */
export function deleteEntity(token: string, kind: EntityKind, id: string): Promise<boolean> {
  const del = DELETE_BY_KIND[kind as Exclude<EntityKind, 'ai-model'>]
  if (del === undefined) {
    throw new TypeError(`Cannot delete an entity of kind "${kind}"`)
  }

  return del(token, id)
}

/**
 * A `Snapshotter` that serves entities from an already-fetched hub collection
 * instead of re-fetching them, so a clean's pre-delete backup reuses the scan it
 * already did rather than hitting the API a second time.
 */
export function createCollectionSnapshotter(collection: DependencyCollection): Snapshotter {
  return async (refs) => {
    const snapshot: DependencyCollection = new Map()
    const missing: EntityRef[] = []

    for (const ref of refs) {
      const entity = collection.get(ref.kind)?.get(ref.id)
      if (entity === undefined) {
        missing.push(ref)
        continue
      }

      const byId = snapshot.get(ref.kind) ?? new Map<string, unknown>()
      byId.set(ref.id, entity)
      snapshot.set(ref.kind, byId)
    }

    return {collection: snapshot, missing}
  }
}
