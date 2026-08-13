/** The source-hub id → target-hub id mapping shared across one import run. */
export type IdMap = Map<string, string>

/**
 * Marks a target id that stands in for an entity "created" during a dry run,
 * where nothing is actually created and so no real target id exists yet. The
 * prefix is deliberately unlike any real (base64) node id so it never collides
 * with, or is a substring of, a genuine id.
 */
const DRY_RUN_ID_PREFIX = '__workforce-dry-run__:'

/** A placeholder target id for an entity created during a dry run. */
export function dryRunPlaceholderId(sourceId: string): string {
  return `${DRY_RUN_ID_PREFIX}${sourceId}`
}

/** Whether an id is a dry-run placeholder produced by {@link dryRunPlaceholderId}. */
export function isDryRunPlaceholderId(id: string): boolean {
  return id.startsWith(DRY_RUN_ID_PREFIX)
}

/**
 * Marks a target id that stands in for a dependency that could not be resolved
 * (e.g. skipped or failed). Recording it in the id-map means dependants
 * reference an obviously-broken id rather than the source hub's id, which —
 * because node ids are global — would otherwise resolve to the wrong hub.
 */
const UNRESOLVED_ID_PREFIX = '__workforce-unresolved__:'

/** A placeholder target id for a dependency that could not be resolved. */
export function unresolvedId(sourceId: string): string {
  return `${UNRESOLVED_ID_PREFIX}${sourceId}`
}

/** Whether an id is an unresolved placeholder produced by {@link unresolvedId}. */
export function isUnresolvedId(id: string): boolean {
  return id.startsWith(UNRESOLVED_ID_PREFIX)
}

/**
 * Record a source-id → target-id mapping. A no-op when either id is absent, so a
 * dry-run create (no target id yet) or a non-remappable entity is skipped safely.
 */
export function recordId(map: IdMap, sourceId: string | undefined, targetId: string | undefined): void {
  if (sourceId === undefined || targetId === undefined) {
    return
  }

  map.set(sourceId, targetId)
}
