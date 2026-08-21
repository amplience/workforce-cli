import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {IdMap} from './id-map.js'

import {collectReferences, extractReferences} from '../dependencies/extract-references.js'
import {isUnresolvedId} from './id-map.js'

/**
 * Recursively replace every mapped source id inside a parsed value with its
 * target id, including ids embedded in composite strings (e.g. `template-<id>`
 * or `<extensionId>-hello`). Ids that are not in the map are left unchanged.
 * Returns a new value; the input is not mutated.
 */
export function rewriteReferences<T>(value: T, idMap: IdMap): T {
  return rewrite(value, idMap) as T
}

function rewrite(value: unknown, idMap: IdMap): unknown {
  if (typeof value === 'string') {
    return rewriteString(value, idMap)
  }

  if (Array.isArray(value)) {
    return value.map((entry) => rewrite(entry, idMap))
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      result[key] = rewrite(entry, idMap)
    }

    return result
  }

  return value
}

function rewriteString(value: string, idMap: IdMap): string {
  let result = value
  for (const [source, target] of idMap) {
    if (result.includes(source)) {
      result = result.split(source).join(target)
    }
  }

  return result
}

/**
 * Rewrite the dependency ids inside a flow's `flow` JSON string. Returns the
 * re-serialised definition and the dependency references that could not be
 * mapped (missing from the id-map), so the caller can warn and continue. Throws
 * when the flow definition is not valid JSON.
 */
export function rewriteFlowDefinition(flowJson: string, idMap: IdMap): {json: string; unmapped: EntityRef[]} {
  let parsed: unknown
  try {
    parsed = JSON.parse(flowJson)
  } catch {
    throw new Error('The flow definition is not valid JSON')
  }

  // AI-model ids are global and stable across hubs, so they are deliberately
  // never remapped (absent from the id-map) and must not be reported as unresolved.
  // A reference mapped to an `unresolved-` placeholder is still reported as
  // unmapped so the caller can warn about the broken dependency.
  const unmapped = extractReferences(flowJson).filter((ref) => {
    if (ref.kind === 'ai-model') {
      return false
    }

    const mapped = idMap.get(ref.id)
    return mapped === undefined || isUnresolvedId(mapped)
  })
  const rewritten = rewrite(parsed, idMap)

  return {json: JSON.stringify(rewritten), unmapped}
}

/**
 * Rewrite the dependency ids inside a parsed entity (e.g. a brand or custom
 * template) with the id-map, and report the references that could not be mapped
 * to a target-hub id, so the caller can warn and continue. AI-model ids are
 * global and stable across hubs, so they are never remapped and are excluded
 * from the unmapped list. `selfId` is the entity's own id, excluded so an entity
 * is never reported as an unresolved dependency of itself. Returns a new value;
 * the input is not mutated.
 */
export function rewriteItemReferences<T>(item: T, idMap: IdMap, selfId?: string): {unmapped: EntityRef[]; value: T} {
  const unmapped = collectReferences(item, selfId).filter((ref) => {
    if (ref.kind === 'ai-model') {
      return false
    }

    const mapped = idMap.get(ref.id)
    return mapped === undefined || isUnresolvedId(mapped)
  })

  return {unmapped, value: rewrite(item, idMap) as T}
}
