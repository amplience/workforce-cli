import type {EntityKind, EntityRef} from './entity-kinds.js'

/** Resolves a single entity by its opaque id, or `undefined` when not found. */
export type EntityResolver = (id: string) => Promise<unknown>

/** A resolver for every entity kind. */
export type Resolvers = Record<EntityKind, EntityResolver>

/** Resolved dependencies grouped by kind and keyed by (opaque) id. */
export type DependencyCollection = Map<EntityKind, Map<string, unknown>>

/** The outcome of resolving a dependency closure. */
export type ResolutionResult = {
  /** The resolved dependencies, grouped by kind. */
  collection: DependencyCollection
  /** References that could not be found and were skipped. */
  missing: EntityRef[]
}

/** The transitive references reachable from a resolved entity of `kind`. */
function transitiveRefs(kind: EntityKind, data: unknown): EntityRef[] {
  if (typeof data !== 'object' || data === null) {
    return []
  }

  if (kind === 'extension-instance') {
    const instance = data as {extension?: {id?: unknown}; extensionRelease?: {id?: unknown}}
    const refs: EntityRef[] = []
    if (typeof instance.extensionRelease?.id === 'string') {
      refs.push({id: instance.extensionRelease.id, kind: 'extension-release'})
    }

    if (typeof instance.extension?.id === 'string') {
      refs.push({id: instance.extension.id, kind: 'extension'})
    }

    return refs
  }

  // A release belongs to an extension; follow it so the parent extension is
  // exported too and the importer can remap the release's extension reference.
  if (kind === 'extension-release') {
    const release = data as {extension?: {id?: unknown}}
    if (typeof release.extension?.id === 'string') {
      return [{id: release.extension.id, kind: 'extension'}]
    }
  }

  if (kind === 'custom-template') {
    const template = data as {defaultModel?: null | {id?: unknown}}
    if (typeof template.defaultModel?.id === 'string') {
      return [{id: template.defaultModel.id, kind: 'ai-model'}]
    }
  }

  if (kind === 'brand') {
    // A brand carries a default tone, used when a flow selects no tone override,
    // so it never appears in the flow itself.
    const brand = data as {tone?: null | {id?: unknown}}
    if (typeof brand.tone?.id === 'string') {
      return [{id: brand.tone.id, kind: 'tone'}]
    }
  }

  return []
}

/**
 * Resolve the de-duplicated dependency-tree closure for the given seed
 * references. Each unique id is resolved at most once; transitive references
 * (extension-instance → release + extension; custom-template → ai-model;
 * brand → default tone) are followed. A referenced dependency that cannot be
 * found is skipped and reported in `missing` — resolution continues for the
 * remaining dependencies rather than aborting. (Errors thrown by a resolver,
 * e.g. network failures, still propagate.)
 *
 * `onProgress` is called after each id is processed with the running resolved
 * count and the number still queued (the total isn't known upfront since
 * transitive refs are discovered as resolution proceeds).
 */
export async function resolveDependencies(
  seeds: EntityRef[],
  resolvers: Resolvers,
  onProgress?: (resolved: number, queued: number) => void,
): Promise<ResolutionResult> {
  const collection: DependencyCollection = new Map()
  const missing: EntityRef[] = []
  const processed = new Set<string>()
  const queue: EntityRef[] = [...seeds]

  while (queue.length > 0) {
    const ref = queue.shift() as EntityRef

    if (processed.has(ref.id)) {
      continue
    }

    processed.add(ref.id)

    // eslint-disable-next-line no-await-in-loop
    const data = await resolvers[ref.kind](ref.id)

    // A dependency that cannot be found is skipped (and reported) so the export
    // can still succeed with the dependencies that do resolve.
    if (data === undefined) {
      missing.push(ref)
      onProgress?.(processed.size, queue.length)
      continue
    }

    let byId = collection.get(ref.kind)
    if (byId === undefined) {
      byId = new Map()
      collection.set(ref.kind, byId)
    }

    byId.set(ref.id, data)

    for (const next of transitiveRefs(ref.kind, data)) {
      if (!processed.has(next.id)) {
        queue.push(next)
      }
    }

    onProgress?.(processed.size, queue.length)
  }

  return {collection, missing}
}
