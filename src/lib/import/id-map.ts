/** The source-hub id → target-hub id mapping shared across one import run. */
export type IdMap = Map<string, string>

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
