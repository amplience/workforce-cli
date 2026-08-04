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
 * Extract the de-duplicated dependency references from a flow's `flow` property
 * (an escaped JSON string). Every string value anywhere in the flow is
 * inspected: those that base64-decode to a `<Kind>:<key>` global id are
 * classified by their decoded `<Kind>` prefix, and ids whose kind is not a
 * migratable dependency (e.g. `User`, agents, unknown) are dropped. Walking the
 * whole structure keeps discovery robust to schema and action-type changes.
 * Throws when the flow definition is not valid JSON.
 */
export function extractReferences(flowJson: string): EntityRef[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(flowJson)
  } catch {
    throw new Error('The flow definition is not valid JSON')
  }

  const candidates: string[] = []
  collectStrings(parsed, candidates)

  const seen = new Set<string>()
  const refs: EntityRef[] = []

  for (const candidate of candidates) {
    if (seen.has(candidate)) {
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
