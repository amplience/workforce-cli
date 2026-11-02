import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {ImportOutcome} from './importer.js'
import type {Stage, StageResult, UnresolvedReference} from './orchestrate.js'
import type {ImportReporter} from './reporter.js'
import type {UnresolvedScan} from './scan-unresolved.js'

import {scanUnresolvedReferences} from './scan-unresolved.js'

/** The entities skipped for unresolved dependencies, keyed by kind and label, with what each could not resolve. */
export type SkippedEntities = Map<
  string,
  {kind: string; label: string; unresolved: Array<{dependency: EntityRef; reason: string}>}
>

export function recordSkipped(
  skipped: SkippedEntities,
  entity: {kind: string; label: string},
  unresolved: {dependency: EntityRef; reason: string},
): void {
  const {kind, label} = entity
  const key = `${kind}\0${label}`
  const entry = skipped.get(key) ?? {kind, label, unresolved: []}
  entry.unresolved.push(unresolved)
  skipped.set(key, entry)
}

export function recordScannedItem(
  skipped: SkippedEntities,
  kind: string,
  refs: undefined | UnresolvedReference[],
): void {
  for (const ref of refs ?? []) {
    recordSkipped(skipped, {kind, label: ref.from}, {dependency: ref, reason: ref.reason ?? ''})
  }
}

/** Record every stage item the pre-import scan found blocked, so it is reported before the import starts. */
export function recordScannedStages(skipped: SkippedEntities, stages: Stage[], scan: UnresolvedScan): void {
  for (const stage of stages) {
    for (const item of stage.items) {
      recordScannedItem(skipped, stage.def.kind, scan.get(item))
    }
  }
}

/** Scan the dependency stages together with the main entities that are imported after them. */
export function scanDependencyImport<I>(
  stages: Stage[],
  items: I[],
  kind: string,
  describe: (item: I) => {label: string; references: EntityRef[]},
): UnresolvedScan {
  return scanUnresolvedReferences(
    stages,
    items.map((item) => ({item, kind, ...describe(item)})),
  )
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

/** Report each stage's skipped and failed items, and record the unresolved references only discovered by running. */
export function reportStageResults(
  reporter: ImportReporter,
  stageResults: StageResult[],
  outcomeBySourceId: Map<string, ImportOutcome>,
  skipped: SkippedEntities,
): void {
  for (const stage of stageResults) {
    for (const outcome of stage.outcomes) {
      const label = outcome.label ?? outcome.sourceId ?? ''
      if (outcome.action === 'skipped' && outcome.reason !== undefined) {
        reporter.toTerminal(`Skipped ${stage.kind} "${label}" - ${outcome.reason}`)
      } else if (outcome.action === 'failed' && outcome.error !== undefined) {
        reporter.toTerminal(`Failed to import ${stage.kind} "${label}" - ${outcome.error}`)
      }
    }

    for (const ref of stage.unresolved) {
      const reason = ref.reason ?? unresolvedReason(outcomeBySourceId.get(ref.id))
      const message = `Unresolved ${ref.kind} dependency "${ref.id}" in ${stage.kind} "${ref.from}" - ${reason}`
      reporter.toTerminalAndLog(message)
      recordSkipped(skipped, {kind: stage.kind, label: ref.from}, {dependency: ref, reason})
    }
  }
}

/** One `Unresolved ... dependency` line per skipped entity reference, plus how many distinct dependencies there are. */
export function summariseSkipped(skipped: SkippedEntities): {dependencyCount: number; lines: string[]} {
  const dependencies = new Set<string>()
  const lines: string[] = []
  for (const {kind, label, unresolved} of skipped.values()) {
    for (const {dependency, reason} of unresolved) {
      dependencies.add(`${dependency.kind}\0${dependency.id}`)
      lines.push(`Unresolved ${dependency.kind} dependency "${dependency.id}" in ${kind} "${label}" - ${reason}`)
    }
  }

  return {dependencyCount: dependencies.size, lines}
}

/** The rows of the skipped-entities table: entity, dependency, reason. */
export function skippedEntityRows(skipped: SkippedEntities): string[][] {
  return [...skipped.values()].flatMap(({kind, label, unresolved}) =>
    unresolved.map(({dependency, reason}) => [`${kind}\n${label}`, `${dependency.kind}\n${dependency.id}`, reason]),
  )
}
