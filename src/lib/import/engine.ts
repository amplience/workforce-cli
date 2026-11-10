import type {ImportActionCounts} from '../../types/import.js'
import type {
  Decision,
  ExistingIndex,
  ImportContext,
  ImporterDefinition,
  ImportOutcome,
  UnresolvedReference,
} from './importer.js'

import {tally} from './counts.js'
import {dryRunPlaceholderId, recordId} from './id-map.js'

/**
 * Build a match index from the entities that already exist on the hub. A key
 * that maps to more than one entity is recorded as ambiguous and excluded from
 * `get`, so callers skip it rather than matching an arbitrary entity.
 */
export function buildExistingIndex<E>(entities: E[], keyOf: (entity: E) => string): ExistingIndex<E> {
  const counts = new Map<string, number>()
  for (const entity of entities) {
    const key = keyOf(entity)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const byKey = new Map<string, E>()
  const ambiguous = new Set<string>()
  for (const entity of entities) {
    const key = keyOf(entity)
    if ((counts.get(key) ?? 0) > 1) {
      ambiguous.add(key)
    } else {
      byKey.set(key, entity)
    }
  }

  return {
    get: (key) => byKey.get(key),
    isAmbiguous: (key) => ambiguous.has(key),
  }
}

/**
 * Keys that map to more than one distinct source id across the import data. The
 * same key with the same id is one entity (de-duplicated on import); a key with
 * conflicting ids is ambiguous and its items are skipped.
 */
export function findAmbiguousImportKeys<I>(
  items: I[],
  keyOf: (item: I) => string,
  idOf: (item: I) => string | undefined,
): Set<string> {
  const idsByKey = new Map<string, Set<string>>()
  for (const item of items) {
    const key = keyOf(item)
    const ids = idsByKey.get(key) ?? new Set<string>()
    ids.add(idOf(item) ?? '')
    idsByKey.set(key, ids)
  }

  const ambiguous = new Set<string>()
  for (const [key, ids] of idsByKey) {
    if (ids.size > 1) {
      ambiguous.add(key)
    }
  }

  return ambiguous
}

/** The default decision: update when an entity already matches, otherwise create. */
function defaultDecide<E>(existing: E | undefined): Decision<E> {
  return existing === undefined ? {kind: 'create'} : {existing, kind: 'update'}
}

async function apply<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  item: I,
  decision: Decision<E>,
  options: {dryRun: boolean; resolveOnly?: boolean},
): Promise<ImportOutcome> {
  const {dryRun, resolveOnly} = options
  switch (decision.kind) {
    case 'create': {
      // Resolve-only never creates - there is nothing on the target hub to match, so this reference stays unresolved.
      if (resolveOnly) {
        return {action: 'skipped', reason: 'not found on the target hub - re-run with --with-dependencies to create it'}
      }

      if (dryRun) {
        return {action: 'created'}
      }

      const created = await def.transport.create(def.buildCreate(item))
      return {action: 'created', targetId: created.id}
    }

    // Existing entity kept as-is (not created or updated): reported as skipped
    // with a reason, but its id is still recorded so references to it resolve.
    case 'reuse': {
      return {action: 'skipped', reason: decision.reason, targetId: decision.existing.id}
    }

    case 'skip': {
      return {action: 'skipped', reason: decision.reason}
    }

    case 'update': {
      // Resolve-only matches the existing entity's id but never applies the update.
      if (resolveOnly) {
        return {
          action: 'skipped',
          reason:
            'matched an existing entity on the target hub - not modified (re-run with --with-dependencies to update it)',
          targetId: decision.existing.id,
        }
      }

      if (dryRun) {
        return {action: 'updated', targetId: decision.existing.id}
      }

      const updated = await def.transport.update(def.buildUpdate(item, decision.existing))
      return {action: 'updated', targetId: updated.id}
    }
  }
}

/**
 * Import a single item. Returns the cached outcome for a repeated source id
 * (import-once); otherwise checks ambiguity, decides create/update/reuse/skip,
 * applies it (mutations are no-ops in a dry run), records the source → target id
 * mapping, tallies the action and caches the result. Never throws — a failing
 * transport yields a `failed` outcome so the run can continue.
 */
export async function importItem<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  item: I,
  ctx: ImportContext<E>,
  counts: ImportActionCounts,
): Promise<ImportOutcome> {
  const sourceId = def.sourceId(item)
  if (sourceId !== undefined) {
    const cached = ctx.cache.get(sourceId)
    if (cached !== undefined) {
      return cached
    }
  }

  const key = def.matchKey(item)
  const unresolved = ctx.unresolved?.(item) ?? []
  const outcome =
    unresolved.length > 0
      ? {action: 'skipped' as const, reason: describeUnresolved(unresolved)}
      : await resolveOutcome(def, item, key, ctx)
  const result: ImportOutcome = {...outcome, label: def.label(item), sourceId}

  // In a dry run nothing is created, so a created entity has no real target id.
  // Record a synthetic placeholder so dependants treat it as brand new; without
  // one the reference falls back to the unmapped source id, which — because node
  // ids are global — resolves to the source entity and is misreported (e.g. a
  // new release matched against the source hub and reported as an update).
  if (ctx.dryRun && result.action === 'created' && result.targetId === undefined && sourceId !== undefined) {
    result.targetId = dryRunPlaceholderId(sourceId)
  }

  recordId(ctx.idMap, sourceId, result.targetId)

  tally(counts, result.action)
  if (sourceId !== undefined) {
    ctx.cache.set(sourceId, result)
  }

  return result
}

/** The skip reason for an item that references dependencies which could not be resolved. */
export function describeUnresolved(refs: UnresolvedReference[]): string {
  return `has unresolved dependencies - ${refs.map((ref) => `${ref.kind} "${ref.id}" (${ref.reason})`).join(', ')}`
}

/** Explain why a reference could not be mapped to a target-hub id. */
export function unresolvedReason(outcome: ImportOutcome | undefined): string {
  if (outcome === undefined) {
    return 'not found in the dependency files'
  }

  if (outcome.action === 'skipped' && outcome.reason !== undefined) {
    return outcome.reason
  }

  if (outcome.action === 'failed' && outcome.error !== undefined) {
    return `import failed - ${outcome.error}`
  }

  return 'could not be mapped to the target hub'
}

/**
 * The pure decision for one item, without applying it: `undefined` when the
 * item's key is ambiguous (either within the import data or against the
 * existing entities), so callers can distinguish "no decision" from "skip".
 * Shared by `resolveOutcome` and by planning code (e.g. backups) so the two
 * can never disagree about which items would be updated.
 */
export function decideFor<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  item: I,
  key: string,
  ctx: Pick<ImportContext<E>, 'importAmbiguous' | 'index' | 'resolveOnly'>,
): Decision<E> | undefined {
  if (ctx.importAmbiguous.has(key) || ctx.index.isAmbiguous(key)) {
    return undefined
  }

  const existing = ctx.index.get(key)
  return def.decide ? def.decide(item, existing, ctx.index, ctx.resolveOnly ?? false) : defaultDecide(existing)
}

/** Why an item can't be matched to a single entity, or `undefined` when its key is unambiguous. */
export function ambiguityReason<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  item: I,
  key: string,
  ctx: Pick<ImportContext<E>, 'importAmbiguous' | 'index'>,
): string | undefined {
  if (ctx.importAmbiguous.has(key)) {
    return `"${def.label(item)}" appears more than once in the import data`
  }

  if (ctx.index.isAmbiguous(key)) {
    return `"${def.label(item)}" matches more than one existing ${def.kind} on the hub`
  }

  return undefined
}

async function resolveOutcome<I, E extends {id: string}, C, U>(
  def: ImporterDefinition<I, E, C, U>,
  item: I,
  key: string,
  ctx: ImportContext<E>,
): Promise<ImportOutcome> {
  const ambiguity = ambiguityReason(def, item, key, ctx)
  if (ambiguity !== undefined) {
    return {action: 'skipped', reason: ambiguity}
  }

  const decision = decideFor(def, item, key, ctx) as Decision<E>

  try {
    return await apply(def, item, decision, {dryRun: ctx.dryRun, resolveOnly: ctx.resolveOnly})
  } catch (error) {
    return {action: 'failed', error: error instanceof Error ? error.message : String(error)}
  }
}
