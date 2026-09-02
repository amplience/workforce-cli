import type {EntityRef} from '../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../lib/dependencies/resolve-dependencies.js'

import {createResolvers} from './dependencies.service.js'

/** The outcome of snapshotting a fixed set of entity refs. */
export type SnapshotResult = {
  collection: DependencyCollection
  /** Refs that could not be resolved (already deleted, or never existed). */
  missing: EntityRef[]
}

export type SnapshotProgress = {
  index: number
  ref: EntityRef
  total: number
}

/** Resolves a fixed list of entity refs to their current state. */
export type Snapshotter = (
  refs: EntityRef[],
  onProgress?: (progress: SnapshotProgress) => void,
) => Promise<SnapshotResult>

/**
 * Build a snapshotter that captures the *current* (pre-change) state of
 * exactly the given entity refs — used to back up entities immediately before
 * an import overwrites them. Unlike `resolveDependencies`, it never follows
 * transitive references: the entities about to be overwritten are already
 * fully known, so only those need capturing, not their dependencies too.
 */
export function createSnapshotter(token: string, hubId: string): Snapshotter {
  const resolvers = createResolvers(token, hubId)

  return async (refs, onProgress) => {
    const collection: DependencyCollection = new Map()
    const missing: EntityRef[] = []

    for (const [index, ref] of refs.entries()) {
      onProgress?.({index, ref, total: refs.length})

      // eslint-disable-next-line no-await-in-loop
      const data = await resolvers[ref.kind](ref.id)

      if (data === undefined) {
        missing.push(ref)
        continue
      }

      let byId = collection.get(ref.kind)
      if (byId === undefined) {
        byId = new Map()
        collection.set(ref.kind, byId)
      }

      byId.set(ref.id, data)
    }

    return {collection, missing}
  }
}
