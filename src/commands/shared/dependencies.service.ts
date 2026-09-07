import type {DependencyCollection, EntityResolver, Resolvers} from '../../lib/dependencies/resolve-dependencies.js'
import type {AIModel} from '../../types/ai-models.js'
import type {ExtensionRelease} from '../../types/extensions.js'

import {fetchContentGenerationModels} from '../ai-models/ai-models.service.js'
import {fetchAllAudiences} from '../audiences/audiences.service.js'
import {fetchBrands} from '../brands/brands.service.js'
import {fetchBrandsForExport} from '../brands/export/export.service.js'
import {fetchCustomTemplatesForExport} from '../custom-templates/export/export.service.js'
import {fetchCustomTemplate} from '../custom-templates/get/get.service.js'
import {listAllExtensions} from '../extensions/extensions.service.js'
import {fetchExtension} from '../extensions/get/get.service.js'
import {fetchExtensionInstancesForExport} from '../extensions/instances/export/export.service.js'
import {fetchExtensionRelease} from '../extensions/releases/get/get.service.js'
import {listReleases} from '../extensions/releases/releases.service.js'
import {fetchAllContentFlows, fetchContentFlow} from '../flows/flows.service.js'
import {fetchAllContentGenerationTones} from '../tones/tones.service.js'
import {fetchAllWebhookListenersForExport} from '../webhooks/webhooks.service.js'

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

/** Index a kind's entities by their (opaque) id for a `DependencyCollection`. */
function indexById<T extends {id: string}>(items: T[]): Map<string, unknown> {
  return new Map(items.map((item) => [item.id, item]))
}

/**
 * Fetch every release of every extension on the hub, re-fetching each by id so
 * its source files (needed to recreate the release on import) are included.
 */
async function fetchAllExtensionReleases(
  token: string,
  extensions: ReadonlyArray<{id: string}>,
  onProgress?: (message: string) => void,
): Promise<ExtensionRelease[]> {
  const releases: ExtensionRelease[] = []

  for (const extension of extensions) {
    // eslint-disable-next-line no-await-in-loop
    const summaries = await listReleases(token, extension.id)
    for (const summary of summaries) {
      // eslint-disable-next-line no-await-in-loop
      const release = await fetchExtensionRelease(token, summary.id)
      if (release !== undefined) {
        releases.push(release)
      }
    }

    onProgress?.(`Fetching extension releases... ${releases.length} fetched`)
  }

  return releases
}

/**
 * Fetch every exportable entity on the hub, grouped by kind, for a full-hub
 * export. Unlike `createResolvers` (which fetches specific dependencies by id),
 * this uses each kind's hub-wide list fetcher — so it exports everything on the
 * hub, whether or not any flow references it. Secret placeholders are already
 * applied by the extension-instance and webhook export fetchers, and AI models
 * are exported as their per-hub configuration `{id, label, enabled}`.
 * `onProgress` is called with a human message before each kind is fetched.
 */
export async function fetchEntireHub(
  token: string,
  hubId: string,
  onProgress?: (message: string) => void,
): Promise<DependencyCollection> {
  const collection: DependencyCollection = new Map()

  onProgress?.('Fetching AI models...')
  const models = await fetchContentGenerationModels(token, hubId)
  collection.set(
    'ai-model',
    indexById(models.map((model) => ({enabled: model.enabled, id: model.id, label: model.label}))),
  )

  onProgress?.('Fetching audiences...')
  collection.set('audience', indexById(await fetchAllAudiences(token, hubId)))

  onProgress?.('Fetching brands...')
  collection.set('brand', indexById(await fetchBrandsForExport(token, hubId)))

  onProgress?.('Fetching custom templates...')
  collection.set('custom-template', indexById(await fetchCustomTemplatesForExport(token, hubId)))

  onProgress?.('Fetching extensions...')
  const extensions = await listAllExtensions(token, hubId)
  collection.set('extension', indexById(extensions))

  onProgress?.('Fetching extension releases...')
  collection.set('extension-release', indexById(await fetchAllExtensionReleases(token, extensions, onProgress)))

  onProgress?.('Fetching extension instances...')
  collection.set('extension-instance', indexById(await fetchExtensionInstancesForExport(token, hubId)))

  onProgress?.('Fetching tones of voice...')
  collection.set('tone', indexById(await fetchAllContentGenerationTones(token, hubId)))

  onProgress?.('Fetching webhooks...')
  collection.set('webhook', indexById(await fetchAllWebhookListenersForExport(token, hubId)))

  onProgress?.('Fetching flows...')
  collection.set('flow', indexById(await fetchAllContentFlows(token, hubId)))

  return collection
}
