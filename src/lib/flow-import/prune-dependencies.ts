import type {EntityRef} from '../flow-export/entity-kinds.js'
import type {Stage} from '../import/orchestrate.js'

import {collectReferences} from '../flow-export/extract-references.js'

/** Read an item's opaque source id, or `undefined` when it has none. */
function itemId(item: unknown): string | undefined {
  const {id} = item as {id?: unknown}
  return typeof id === 'string' ? id : undefined
}

/**
 * Restrict dependency stages to only the entities transitively referenced by
 * `seeds` (the references extracted from the flows being imported).
 *
 * The dependency files hold a full export of every dependency in the source
 * hub, but importing a subset of flows must only import the dependencies those
 * flows actually use. Starting from the flows' references, this walks the
 * dependency graph — following references discovered inside each kept entity
 * (e.g. an extension instance's release and extension, a brand's default tone,
 * a custom template's model) — and drops every unreferenced entity. Stages left
 * with no items are removed so they never run.
 */
export function pruneDependencyStages(stages: Stage[], seeds: EntityRef[]): Stage[] {
  const itemsById = new Map<string, unknown>()
  for (const stage of stages) {
    for (const item of stage.items) {
      const id = itemId(item)
      if (id !== undefined) {
        itemsById.set(id, item)
      }
    }
  }

  const kept = new Set<string>()
  const queue: string[] = seeds.map((ref) => ref.id)

  while (queue.length > 0) {
    const id = queue.shift() as string
    if (kept.has(id)) {
      continue
    }

    const item = itemsById.get(id)
    // Referenced but not present in the dependency files; a genuinely missing
    // dependency is reported elsewhere when the flow reference fails to resolve.
    if (item === undefined) {
      continue
    }

    kept.add(id)

    for (const ref of collectReferences(item)) {
      if (!kept.has(ref.id)) {
        queue.push(ref.id)
      }
    }
  }

  return stages
    .map((stage) => ({...stage, items: stage.items.filter((item) => kept.has(itemId(item) ?? ''))}))
    .filter((stage) => stage.items.length > 0)
}
