import type {EntityRef} from './entity-kinds.js'

import {resolveEntityKind} from './entity-kinds.js'

/**
 * Recursively collect every string value reachable from `value`, walking
 * objects and arrays, into `out`.
 */
function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value)
    return
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, out)
    }

    return
  }

  if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) {
      collectStrings(item, out)
    }
  }
}

/**
 * Extract the de-duplicated dependency references reachable from a parsed value.
 * Every string value anywhere in the structure is inspected: those that
 * base64-decode to a `<Kind>:<key>` global id are classified by their decoded
 * `<Kind>` prefix, and ids whose kind is not a migratable dependency (e.g.
 * `User`, agents, unknown) are dropped. Walking the whole structure keeps
 * discovery robust to schema and action-type changes. `selfId` is the entity's
 * own id, excluded so an entity is never treated as a dependency of itself.
 */
export function collectReferences(value: unknown, selfId?: string): EntityRef[] {
  const candidates: string[] = []
  collectStrings(value, candidates)

  const seen = new Set<string>()
  const refs: EntityRef[] = []

  for (const candidate of candidates) {
    if (seen.has(candidate) || candidate === selfId) {
      continue
    }

    seen.add(candidate)

    const kind = resolveEntityKind(candidate)
    if (kind !== undefined) {
      refs.push({id: candidate, kind})
    }
  }

  return refs
}

/**
 * Extract the de-duplicated dependency references from a flow's `flow` property
 * (an escaped JSON string). Throws when the flow definition is not valid JSON.
 */
export function extractReferences(flowJson: string): EntityRef[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(flowJson)
  } catch {
    throw new Error('The flow definition is not valid JSON')
  }

  return collectReferences(parsed)
}
