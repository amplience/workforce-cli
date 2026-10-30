import type {ImportRecord} from '../backup/import-record.js'
import type {EntityKind} from '../dependencies/entity-kinds.js'
import type {ExistingIndex, ImporterDefinition} from './importer.js'
import type {ImportReporter} from './reporter.js'

import {Spinner} from '../progress.js'
import {planOverwrites, planReuses} from './plan.js'

/** Report what a single `ImportRecord.snapshot` call captured, or failed to. */
function reportSnapshot(reporter: ImportReporter, outcome: Awaited<ReturnType<ImportRecord['snapshot']>>): void {
  // Each written file is labelled with its own kind — a snapshot call can back up more than
  // just the stage's own kind (e.g. a merged, previously-unreported kind growing in size).
  for (const file of outcome.written) {
    reporter.toTerminalAndLog(`Backed up ${file.count} ${file.kind}(s) that will be overwritten or reused`)
  }

  for (const ref of outcome.missing) {
    reporter.toTerminalAndLog(`Could not back up ${ref.kind} "${ref.id}" before overwriting it (it may already be gone)`)
  }
}

/**
 * Snapshot the existing entities a stage is about to overwrite or reuse, showing progress on the
 * stage's spinner (or one of its own when the caller has none) and reporting what was captured.
 */
export async function snapshotPlanned(options: {
  existingEntities: Array<{id: string}>
  kind: string
  record: ImportRecord
  reporter: ImportReporter
  spinner?: Spinner
}): Promise<void> {
  const {existingEntities, kind, record, reporter, spinner} = options
  const backingUp = record.dir !== undefined && existingEntities.length > 0
  const ownSpinner = backingUp && spinner === undefined ? new Spinner('').start() : undefined
  const active = spinner ?? ownSpinner

  reporter.attachSpinner(active)
  if (backingUp) {
    active?.update(`Backing up ${existingEntities.length} existing ${kind}(s)...`)
  }

  try {
    const outcome = await record.snapshot(kind as EntityKind, existingEntities, ({index, label, ref, total}) => {
      const percent = Math.round(((index + 1) / total) * 100)
      const progress = `[${percent}%]`.padStart(6)
      active?.update(`${progress} Backing up ${kind} "${label ?? ref.id}"`)
    })
    reportSnapshot(reporter, outcome)
  } finally {
    ownSpinner?.stop()
    reporter.attachSpinner(spinner)
  }
}

/** Plan and snapshot the existing entities a batch of items would overwrite or reuse, and report the outcome. */
export async function snapshotOverwrites<I, E extends {id: string}, C, U>(options: {
  def: ImporterDefinition<I, E, C, U>
  importAmbiguous: Set<string>
  index: ExistingIndex<E>
  items: I[]
  record: ImportRecord
  reporter: ImportReporter
}): Promise<void> {
  const {def, importAmbiguous, index, items, record, reporter} = options
  const overwrites = planOverwrites(def, items, index, importAmbiguous)
  const reuses = planReuses(def, items, index, importAmbiguous)
  await snapshotPlanned({existingEntities: [...overwrites, ...reuses], kind: def.kind, record, reporter})
}
