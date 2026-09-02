import type {EntityKind} from '../dependencies/entity-kinds.js'
import type {Mapping} from './substitution-files.js'

import {findSecretPlaceholders} from '../secret-placeholder.js'
import {applyAndReport, findRemainingMappings} from './substitution-files.js'

/** Where a blob of import content came from — the main file, or one dependency file. */
export type ContentSource = {entityKind?: EntityKind; extension?: 'json' | 'jsonl'; path: string}

/** Transforms raw file contents before parsing. Applied identically to the main file and every dependency file. */
export type ContentTransform = (contents: string, source: ContentSource) => Promise<string> | string

/** What one mapping file (secrets or substitutions) has replaced, left unresolved, or matched more than once, across every source seen so far. */
export type MappingProgress = {multiple: Set<string>; replaced: Set<string>; unresolved: Set<string>}

/** Tracks secrets and substitutions progress across every source a single import run applies them to. */
export type ReplacementTracker = {
  secrets: MappingProgress
  substitutions: MappingProgress
}

export function createReplacementTracker(): ReplacementTracker {
  return {
    secrets: {multiple: new Set(), replaced: new Set(), unresolved: new Set()},
    substitutions: {multiple: new Set(), replaced: new Set(), unresolved: new Set()},
  }
}

/**
 * Build a transform that applies `substitutions` then `secrets` to a source's
 * contents, accumulating what each mapping file replaced, left unresolved, or
 * matched more than once into `tracker`. `onSubstituted`, if given, is called
 * with the substituted-but-not-secret-replaced contents (for `--substitutions-output`).
 * Used for the main file and every dependency file alike, so a mapping is only
 * ever "unused" once nothing anywhere has matched it.
 */
export function createMappingTransform(
  secrets: Mapping[],
  substitutions: Mapping[],
  tracker: ReplacementTracker,
  onSubstituted?: (contents: string, source: ContentSource) => Promise<void> | void,
): ContentTransform {
  return async (contents, source) => {
    const substitutionsApplied = applyAndReport(contents, substitutions, findRemainingMappings)
    for (const from of substitutionsApplied.replaced) tracker.substitutions.replaced.add(from)
    for (const placeholder of substitutionsApplied.unresolved) tracker.substitutions.unresolved.add(placeholder)
    for (const from of substitutionsApplied.multiple) tracker.substitutions.multiple.add(from)

    await onSubstituted?.(substitutionsApplied.result, source)

    const secretsApplied = applyAndReport(substitutionsApplied.result, secrets, findSecretPlaceholders)
    for (const from of secretsApplied.replaced) tracker.secrets.replaced.add(from)
    for (const placeholder of secretsApplied.unresolved) tracker.secrets.unresolved.add(placeholder)
    for (const from of secretsApplied.multiple) tracker.secrets.multiple.add(from)

    return secretsApplied.result
  }
}
