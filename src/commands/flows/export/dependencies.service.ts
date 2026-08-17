import type {EntityResolver, Resolvers} from '../../../lib/dependencies/resolve-dependencies.js'
import type {AIModel} from '../../../types/ai-models.js'

import {fetchContentGenerationModels} from '../../ai-models/ai-models.service.js'
import {fetchAllAudiences} from '../../audiences/audiences.service.js'
import {fetchBrands} from '../../brands/brands.service.js'
import {fetchCustomTemplate} from '../../custom-templates/get/get.service.js'
import {fetchExtension} from '../../extensions/get/get.service.js'
import {fetchExtensionInstancesForExport} from '../../extensions/instances/export/export.service.js'
import {fetchExtensionRelease} from '../../extensions/releases/get/get.service.js'
import {fetchAllContentGenerationTones} from '../../tones/tones.service.js'
import {fetchAllWebhookListenersForExport} from '../../webhooks/webhooks.service.js'
import {fetchContentFlow} from '../get/get.service.js'

/**
 * Build a resolver that fetches a whole hub-level list once (lazily), indexes it
 * by id and answers subsequent lookups from the cache. Used for entity types
 * that have no by-id API (brands, tones, audiences) and for the secret-bearing
 * types whose export fetchers already apply placeholders (extension instances,
 * webhooks).
 */
function lazyIndexResolver<T extends {id: string}>(loader: () => Promise<T[]>): EntityResolver {
  let index: Map<string, T> | undefined

  return async (id) => {
    if (index === undefined) {
      const items = await loader()
      index = new Map(items.map((item) => [item.id, item]))
    }

    return index.get(id)
  }
}

/**
 * Create the per-kind resolvers used to fetch a flow's dependencies from the
 * hub. By-id fetchers are used where the API supports them; the remaining kinds
 * use a lazily-loaded, id-indexed hub list. AI models are exported as their
 * per-hub configuration `{id, label, enabled}`.
 */
export function createResolvers(token: string, hubId: string): Resolvers {
  let modelIndex: Map<string, AIModel> | undefined

  const aiModelResolver: EntityResolver = async (id) => {
    if (modelIndex === undefined) {
      const models = await fetchContentGenerationModels(token, hubId)
      modelIndex = new Map(models.map((model) => [model.id, model]))
    }

    const model = modelIndex.get(id)
    return model === undefined ? undefined : {enabled: model.enabled, id: model.id, label: model.label}
  }

  return {
    'ai-model': aiModelResolver,
    audience: lazyIndexResolver(() => fetchAllAudiences(token, hubId)),
    brand: lazyIndexResolver(() => fetchBrands(token, hubId)),
    'custom-template': (id) => fetchCustomTemplate(token, id),
    extension: (id) => fetchExtension(token, id),
    // Source files are exported with the extension release, not the instance.
    'extension-instance': lazyIndexResolver(() => fetchExtensionInstancesForExport(token, hubId)),
    'extension-release': (id) => fetchExtensionRelease(token, id),
    flow: (id) => fetchContentFlow(token, id),
    tone: lazyIndexResolver(() => fetchAllContentGenerationTones(token, hubId)),
    webhook: lazyIndexResolver(() => fetchAllWebhookListenersForExport(token, hubId)),
  }
}
