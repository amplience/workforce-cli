import {Command, Flags} from '@oclif/core'
import {readFile, writeFile} from 'node:fs/promises'
import {basename, join} from 'node:path'

import type {ImportRecordSummary} from '../lib/backup/import-record.js'
import type {EntityKind, EntityRef} from '../lib/dependencies/entity-kinds.js'
import type {ContentSource, ContentTransform, ReplacementTracker} from '../lib/import/content-transform.js'
import type {IdMap} from '../lib/import/id-map.js'
import type {ExistingIndex, ImporterDefinition, ImportOutcome} from '../lib/import/importer.js'
import type {Stage, StageResult, UnresolvedReference} from '../lib/import/orchestrate.js'
import type {UnresolvedScan} from '../lib/import/scan-unresolved.js'
import type {Mapping} from '../lib/import/substitution-files.js'
import type {ImportActionCounts} from '../types/import.js'

import {createSnapshotter} from '../commands/shared/backup.service.js'
import {buildAllStages, buildDependencyStages} from '../commands/shared/import-transports.service.js'
import {ImportRecord} from '../lib/backup/import-record.js'
import {prepareOutputDir} from '../lib/dependencies/dependency-writer.js'
import {ENTITY_FILE_BASENAME} from '../lib/dependencies/entity-kinds.js'
import {collectReferences} from '../lib/dependencies/extract-references.js'
import {redactArgv} from '../lib/error-report.js'
import {getDefaultLogFilePath} from '../lib/file-logger.js'
import {createMappingTransform, createReplacementTracker} from '../lib/import/content-transform.js'
import {countsLine, emptyCounts} from '../lib/import/counts.js'
import {findAmbiguousImportKeys, importItem} from '../lib/import/engine.js'
import {loadIndex, orchestrate} from '../lib/import/orchestrate.js'
import {planOverwrites, planReuses} from '../lib/import/plan.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {ImportReporter} from '../lib/import/reporter.js'
import {rewriteItemReferences} from '../lib/import/rewrite-references.js'
import {scanUnresolvedReferences} from '../lib/import/scan-unresolved.js'
import {findUnusedMappings, parseSecretsFile, parseSubstitutionsFile} from '../lib/import/substitution-files.js'
import {Spinner} from '../lib/progress.js'
import {input, select} from '../lib/prompts.js'
import {renderKeyValueTable, renderTable} from '../lib/table.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

/** The flags shared by every import command. Spread into a subclass's `static flags`. */
export const importFlags = {
  backup: Flags.boolean({
    allowNo: true,
    default: true,
    description: 'Back up the entities this import would overwrite, and record every applied change, before importing',
  }),
  'backup-dir': Flags.string({
    description: 'Directory to write the backup to, instead of the default ~/.amplience/workforce/backups location',
  }),
  'dry-run': Flags.boolean({
    description: 'Preview the changes without applying them',
    required: false,
  }),
  file: Flags.string({
    char: 'F',
    description: 'Path to a .json or .jsonl file, or the raw file contents, to import',
    required: false,
  }),
  force: Flags.boolean({
    char: 'f',
    description: 'Skip the confirmation prompt',
    required: false,
  }),
  'log-file': Flags.string({
    description:
      'Append the action log to this file, in addition to writing it to stderr (defaults to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)',
  }),
  'secrets-file': Flags.string({
    description: 'Path to a JSON file mapping placeholder tokens to real secret values',
    required: false,
  }),
  'substitutions-file': Flags.string({
    description: 'Path to a JSON file mapping arbitrary strings to their replacement values',
    required: false,
  }),
  'substitutions-output': Flags.string({
    description:
      'Write the substituted (but not secret-replaced) import contents to this directory, including any --dependencies-dir files when --with-dependencies is used. Requires --dry-run',
    required: false,
  }),
}

/**
 * The flags shared by every import command that resolves dependency references against
 * `--dependencies-dir`, whether or not `--with-dependencies` is also creating/updating them.
 * Spread into a subclass's `static flags` alongside `importFlags`.
 */
export const dependencyImportFlags = {
  'dependencies-dir': Flags.string({
    description: 'Directory to read dependencies from (required)',
  }),
  'with-dependencies': Flags.boolean({
    default: false,
    description: 'Also create or update each dependency in the target hub, from --dependencies-dir',
  }),
}

type ImportFlagValues = {
  backup?: boolean
  'backup-dir'?: string
  'dry-run'?: boolean
  file?: string
  force?: boolean
  'log-file'?: string
  'secrets-file'?: string
  'substitutions-file'?: string
  'substitutions-output'?: string
}

/** A generic single-entity import summary. */
export type GenericImportSummary = {
  backup?: ImportRecordSummary
  counts: ImportActionCounts
  dryRun: boolean
  outcomes: ImportOutcome[]
  total: number
}

/** A combined import summary: the entities plus any dependencies imported alongside them. */
export type DependencyImportSummary = {
  backup?: ImportRecordSummary
  counts: ImportActionCounts
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  total: number
}

/** An `importAllStages` summary: every entity kind imported, keyed by kind — there is no single "main" entity. */
export type AllStagesImportSummary = {
  backup?: ImportRecordSummary
  counts: Record<string, ImportActionCounts>
  dryRun: boolean
  total: number
}

/** What one mapping file replaced, left unreplaced, matched more than once, and never matched. */
type ReplacementReport = {
  multiple: Set<string>
  replaced: Set<string>
  unresolved: Set<string>
  unused: Set<string>
}

/** The per-mapping-file reports for a single import run. */
type ReplacementReports = {
  secrets: ReplacementReport
  substitutions: ReplacementReport
}

/** The resolved input every import path starts from, before it diverges. */
type PreparedImport<I> = {
  items: I[]
  secrets: Mapping[]
  source: string
  substitutions: Mapping[]
  tracker: ReplacementTracker
  transform: ContentTransform
}

/** The entities skipped for unresolved dependencies, keyed by kind and label, with what each could not resolve. */
type SkippedEntities = Map<
  string,
  {kind: string; label: string; unresolved: Array<{dependency: EntityRef; reason: string}>}
>

function recordSkipped(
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

/** Record every stage item the pre-import scan found blocked, so it is reported before the import starts. */
function recordScannedStages(skipped: SkippedEntities, stages: Stage[], scan: UnresolvedScan): void {
  for (const stage of stages) {
    for (const item of stage.items) {
      recordScannedItem(skipped, stage.def.kind, scan.get(item))
    }
  }
}

/** Scan the dependency stages together with the main entities that are imported after them. */
function scanDependencyImport<I>(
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

function recordScannedItem(skipped: SkippedEntities, kind: string, refs: undefined | UnresolvedReference[]): void {
  for (const ref of refs ?? []) {
    recordSkipped(skipped, {kind, label: ref.from}, {dependency: ref, reason: ref.reason ?? ''})
  }
}

type UnresolvedChoice = 'cancel' | 'display' | 'import'

const UNRESOLVED_CHOICES: Array<{name: string; value: UnresolvedChoice}> = [
  {name: 'Display unresolved dependencies', value: 'display'},
  {name: 'Import entities with resolved dependencies only', value: 'import'},
  {name: 'Cancel import', value: 'cancel'},
]

/** A one-line counts summary cell for the dependency import table. */
function countsCell(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.failed} failed`
}

/** Render a combined summary of imported entities and their dependencies as a table. */
export function renderDependencyImportSummary(entityNoun: string, summary: DependencyImportSummary): string {
  const rows: Array<[string, string]> = []
  for (const [kind, counts] of Object.entries(summary.dependencies)) {
    rows.push([kind, countsCell(counts)])
  }

  rows.push([`${entityNoun}s`, countsCell(summary.counts)])

  const title = summary.dryRun ? 'Import summary (dry run)' : 'Import summary'
  return renderKeyValueTable(title, rows)
}

/** Render an `importAllStages` summary, one row per entity kind, as a table. */
export function renderAllStagesImportSummary(summary: AllStagesImportSummary): string {
  const rows: Array<[string, string]> = Object.entries(summary.counts).map(([kind, counts]) => [
    kind,
    countsCell(counts),
  ])

  const title = summary.dryRun ? 'Import summary (dry run)' : 'Import summary'
  return renderKeyValueTable(title, rows)
}

/** Report each stage's skipped and failed items, and record the unresolved references only discovered by running. */
function reportStageResults(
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

/** Explain why a reference could not be mapped to a target-hub id. */
function unresolvedReason(outcome: ImportOutcome | undefined): string {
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

/** The filename for the main entity's `--substitutions-output` copy: the original basename when `--file` was a path, else `<entityNoun>.json`. */
function deriveMainFilename(source: string, entityNoun: string): string {
  const match = /^"(.+)"$/.exec(source)
  return match ? basename(match[1]) : `${entityNoun}.json`
}

/**
 * A base command for entity imports. Provides the shared flags and a generic
 * `runImport` that resolves the file, loads existing entities, confirms, runs the
 * engine over each item with progress + logging, and returns a summary — so an
 * importer definition never threads `dryRun` or the run state itself.
 */
export abstract class ImportBaseCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  protected get dryRun(): boolean {
    return (this.flags as ImportFlagValues)['dry-run'] ?? false
  }

  /**
   * Import every entity kind found in `dir` (the layout `hubs export` writes:
   * one file per kind), in dependency order, sharing one id-map so references
   * between kinds resolve. Unlike `importWithDependencies`, there is no single
   * "main" entity that everything else is a dependency of — every kind found
   * is imported directly.
   */
  protected async importAllStages(dir: string): Promise<AllStagesImportSummary> {
    const {hubId, token} = this.profile
    const {dryRun} = this

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()
    const substitutions = await this.resolveSubstitutions()
    const secrets = await this.resolveSecrets()
    const tracker = createReplacementTracker()
    const transform = createMappingTransform(
      secrets,
      substitutions,
      tracker,
      this.substitutionsOutputWriter(substitutionsOutdir, 'entity'),
    )

    const stages = await buildAllStages(token, hubId, dir, {transformContents: transform})
    const total = stages.reduce((sum, stage) => sum + stage.items.length, 0)

    if (total === 0) {
      return this.error(`No entities found in ${dir}`)
    }

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${total} entities across ${stages.length} types from ${dir}. Are you sure?`,
      )
      if (!confirmed) {
        return this.abort()
      }
    }

    const reporter = this.openReporter(`import ${total} entities from ${dir}`)
    reporter.toTerminalAndLog(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${total} entities across ${stages.length} types from ${dir}...`,
    )

    const reports = this.buildReplacementReports(tracker, secrets, substitutions)
    await this.confirmReplacementIssues(reports)
    this.logAllReplacements(reporter, dir, reports)

    const skipped: SkippedEntities = new Map()
    const knownUnresolved = scanUnresolvedReferences(stages)
    recordScannedStages(skipped, stages, knownUnresolved)
    await this.confirmUnresolvedDependencies({reporter, skipped})

    const record = await this.openRecord(stages[0].def.kind as EntityKind)

    const {outcomeBySourceId, stages: stageResults} = await orchestrate(stages, {
      dryRun,
      knownUnresolved,
      onResult(kind, outcome, spinner) {
        record.record(kind, outcome)
        reporter.outcome({
          failed: outcome.action === 'failed',
          lines: reporter.outcomeLines(outcome.label ?? '', kind, outcome),
          spinner,
        })
      },
      onStageEnd(kind, stageTotal, counts) {
        reporter.attachSpinner()
        reporter.toTerminalAndLog(`Imported ${stageTotal} ${kind}(s): ${countsLine(counts)}`)
      },
      onStagePlanned: (kind, existingEntities, spinner) =>
        this.snapshotPlanned({existingEntities, kind, record, reporter, spinner}),
      onStageStart(kind, stageTotal, spinner) {
        reporter.attachSpinner(spinner)
        reporter.toTerminalAndLog(`Importing ${stageTotal} ${kind}(s)...`)
      },
    })

    reportStageResults(reporter, stageResults, outcomeBySourceId, skipped)

    await reporter.close()

    const backup = await record.finish()

    const counts: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      counts[stage.kind] = stage.counts
    }

    const result: AllStagesImportSummary = {backup, counts, dryRun, total}

    this.log('')
    this.log(renderAllStagesImportSummary(result))
    this.logSkippedEntities(skipped, 'Entities skipped due to unresolved dependencies:')
    this.logBackupHint(backup)

    return result
  }

  protected async importParsed<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    items: I[],
    options: {
      confirm?: boolean
      entityNoun: string
      record?: ImportRecord
      reporter?: ImportReporter
      /** The unresolved dependency references of an item; any item with some is skipped rather than imported. */
      unresolved?: (item: I) => EntityRef[]
    },
  ): Promise<GenericImportSummary> {
    const {entityNoun} = options
    const {dryRun} = this
    const total = items.length

    // Blocked items are never imported, so they must not feed lookups or backups with source-hub ids.
    const importable = items.filter((item) => (options.unresolved?.(item) ?? []).length === 0)
    const index = await loadIndex(def, importable)
    const importAmbiguous = findAmbiguousImportKeys(importable, def.matchKey, def.sourceId)

    if ((options.confirm ?? true) && !dryRun) {
      const toCreate = importable.filter(
        (item) => !importAmbiguous.has(def.matchKey(item)) && index.get(def.matchKey(item)) === undefined,
      ).length
      const toUpdate = importable.filter(
        (item) => !importAmbiguous.has(def.matchKey(item)) && index.get(def.matchKey(item)) !== undefined,
      ).length
      const toSkip = total - toCreate - toUpdate

      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} ${entityNoun}(s). Are you sure?`,
      )
      if (!confirmed) {
        return this.abort()
      }
    }

    // A caller-supplied reporter is shared across multiple phases (e.g. dependencies then flows) and is
    // the caller's responsibility to close; otherwise this call owns its own header and lifecycle.
    const reporter = options.reporter ?? this.openReporter(`import ${total} ${entityNoun}(s)`)
    // A caller-supplied record spans multiple phases too (dependencies then the main entities); this call
    // only finishes (writes the manifest, closes the journal) the record it opened itself.
    const record = options.record ?? (await this.openRecord(def.kind as EntityKind))
    await this.snapshotOverwrites({def, importAmbiguous, index, items: importable, record, reporter})

    const counts = emptyCounts()
    const ctx = {
      cache: new Map<string, ImportOutcome>(),
      dryRun,
      idMap: new Map<string, string>(),
      importAmbiguous,
      index,
      unresolved: options.unresolved as ((item: unknown) => EntityRef[]) | undefined,
    }

    const outcomes = await forEachWithProgress<I, ImportOutcome>(items, {
      label: (item) => reporter.format(`Importing ${entityNoun} "${def.label(item)}"`),
      onResult(outcome, item, _index, spinner) {
        record.record(def.kind, outcome)
        reporter.outcome({
          failed: outcome.action === 'failed',
          lines: reporter.outcomeLines(def.label(item), entityNoun, outcome),
          spinner,
        })
      },
      process: (item) => importItem(def, item, ctx, counts),
    })

    if (options.reporter === undefined) {
      await reporter.close()
    }

    const backup = options.record === undefined ? await record.finish() : undefined

    return {backup, counts, dryRun, outcomes, total}
  }

  /**
   * Import entities together with the dependencies they reference, read from a
   * `--dependencies-dir` in the same per-type layout a flow export writes: the
   * seed references are extracted from each item, the matching dependency files
   * are imported first (in dependency order, pruned to what is referenced), then
   * each item's references are remapped to their target-hub ids before the items
   * themselves are imported.
   */
  protected async importWithDependencies<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    dependencyReferences?: (item: I) => EntityRef[]
    dir: string
    entityNoun: string
    resolveOnly: boolean
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
  }): Promise<DependencyImportSummary> {
    const {def, dir, entityNoun, resolveOnly} = options
    const {hubId, token} = this.profile
    const {dryRun} = this

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()

    const {items, secrets, source, substitutions, tracker, transform} = await this.prepare(def, entityNoun, {
      onSubstituted: this.substitutionsOutputWriter(substitutionsOutdir, entityNoun),
    })

    const dependenciesSuffix = resolveOnly ? '' : ' and their dependencies'

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${items.length} ${entityNoun}(s)${dependenciesSuffix}. Are you sure?`,
      )
      if (!confirmed) {
        return this.abort()
      }
    }

    const reporter = this.openReporter(`import ${items.length} ${entityNoun}(s)${dependenciesSuffix} from ${source}`)
    reporter.toTerminalAndLog(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s)${dependenciesSuffix} from ${source}...`,
    )

    const seeds = items.flatMap(
      (item) => options.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item)),
    )

    // Dependency files are only read for their labels when resolving without --with-dependencies -
    // their contents are never imported, so secrets/substitutions checking would only produce noise.
    const stages = await buildDependencyStages(token, hubId, dir, {
      seeds,
      transformContents: resolveOnly ? undefined : transform,
    })

    // A mapping is only truly unused if it matched nothing in the main file or any
    // dependency file, so derive it here now that every source has been processed.
    const reports = this.buildReplacementReports(tracker, secrets, substitutions)

    await this.confirmReplacementIssues(reports)

    this.logAllReplacements(reporter, source, reports)

    const skipped: SkippedEntities = new Map()

    // Without --with-dependencies nothing in the dependency files is imported, so what can't be resolved
    // is only known once they have been matched against the target hub (read-only), further below.
    const knownUnresolved = resolveOnly
      ? new Map<unknown, UnresolvedReference[]>()
      : scanDependencyImport(stages, items, entityNoun, (item) => ({
          label: def.label(item),
          references: options.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item)),
        }))
    recordScannedStages(skipped, stages, knownUnresolved)
    for (const item of items) {
      recordScannedItem(skipped, entityNoun, knownUnresolved.get(item))
    }

    if (!resolveOnly) {
      await this.confirmUnresolvedDependencies({reporter, skipped})
    }

    const record = await this.openRecord(def.kind as EntityKind)

    const {
      idMap,
      outcomeBySourceId,
      stages: stageResults,
    } = await orchestrate(stages, {
      dryRun,
      knownUnresolved,
      onResult(kind, outcome, spinner) {
        record.record(kind, outcome)
        reporter.outcome({
          failed: outcome.action === 'failed',
          lines: reporter.outcomeLines(outcome.label ?? '', kind, outcome),
          spinner,
        })
      },
      onStageEnd(kind, total, counts) {
        reporter.attachSpinner()
        reporter.toTerminalAndLog(`${resolveOnly ? 'Resolved' : 'Imported'} ${total} ${kind}(s): ${countsLine(counts)}`)
      },
      // When resolving only, dependencies are matched by label against the target
      // hub - never created or updated - so a pre-import backup snapshot has nothing to record.
      onStagePlanned: resolveOnly
        ? undefined
        : (kind, existingEntities, spinner) =>
            this.snapshotPlanned({existingEntities, kind, record, reporter, spinner}),
      onStageStart(kind, total, spinner) {
        reporter.attachSpinner(spinner)
        reporter.toTerminalAndLog(`${resolveOnly ? 'Resolving' : 'Importing'} ${total} ${kind}(s)...`)
      },
      resolveOnly,
    })

    reportStageResults(reporter, stageResults, outcomeBySourceId, skipped)

    const {blocked, rewritten} = this.rewriteMainItems(items, {
      announce: !resolveOnly,
      def,
      entityNoun,
      idMap,
      knownUnresolved,
      outcomeBySourceId,
      reporter,
      rewriteDependencies: options.rewriteDependencies,
      skipped,
    })

    if (resolveOnly) {
      await this.confirmUnresolvedDependencies({record, reporter, skipped})
    }

    reporter.toTerminalAndLog(`Importing ${rewritten.length} ${entityNoun}(s)...`)

    const summary = await this.importParsed(def, rewritten, {
      confirm: false,
      entityNoun,
      record,
      reporter,
      unresolved: (item) => blocked.get(item) ?? [],
    })

    reporter.toTerminalAndLog(`Imported ${summary.total} ${entityNoun}(s): ${countsLine(summary.counts)}`)

    await reporter.close()

    const backup = await record.finish()

    const dependencies: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const result: DependencyImportSummary = {backup, counts: summary.counts, dependencies, dryRun, total: summary.total}

    this.log('')
    this.log(renderDependencyImportSummary(entityNoun, result))
    this.logSkippedEntities(skipped, 'Entities skipped due to unresolved dependencies:')
    this.logBackupHint(backup)

    return result
  }

  /** Resolve the dependencies directory, prompting in a TTY and erroring otherwise when omitted. */
  protected async resolveDependenciesDir(): Promise<string> {
    let dir = (this.flags as {'dependencies-dir'?: string})['dependencies-dir']
    if (dir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-dir flag is required')
      }

      dir = await input({message: 'Directory to read dependencies from'})
    }

    return dir
  }

  protected async runImport<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    entityNoun: string
  }): Promise<GenericImportSummary> {
    const {def, entityNoun} = options
    const {dryRun} = this

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()

    const {items, secrets, source, substitutions, tracker} = await this.prepare(def, entityNoun, {
      onSubstituted: this.substitutionsOutputWriter(substitutionsOutdir, entityNoun),
    })

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) from ${source}...`)
    this.log('')

    const reporter = this.openReporter(`import ${items.length} ${entityNoun}(s)`)

    await this.confirmMultiple(tracker.substitutions.multiple.size, 'substitution value')
    await this.confirmMultiple(tracker.secrets.multiple.size, 'secret placeholder')

    this.logAllReplacements(reporter, source, this.buildReplacementReports(tracker, secrets, substitutions))

    const summary = await this.importParsed(def, items, {entityNoun, reporter})

    await reporter.close()

    this.log('')
    this.log(reporter.format(countsLine(summary.counts)))
    this.logBackupHint(summary.backup)

    return summary
  }

  /** Derive final `unused` mappings now that every source (main file + dependencies) has run. */
  private buildReplacementReports(
    tracker: ReplacementTracker,
    secrets: Mapping[],
    substitutions: Mapping[],
  ): ReplacementReports {
    return {
      secrets: {...tracker.secrets, unused: findUnusedMappings(tracker.secrets.replaced, secrets)},
      substitutions: {
        ...tracker.substitutions,
        unused: findUnusedMappings(tracker.substitutions.replaced, substitutions),
      },
    }
  }

  /** Prompt the user to continue if any values matched more than once; errors on refusal. */
  private async confirmMultiple(count: number, noun: string): Promise<void> {
    if (count === 0 || this.dryRun) return
    const confirmed = await this.confirm(
      `${count} ${noun}(s) matched more than once in the import data and will all be replaced. Continue anyway?`,
    )
    if (!confirmed) {
      return this.abort()
    }
  }

  /** Prompt the user to continue for each mapping file that left something unreplaced, unused or matched more than once. */
  private async confirmReplacementIssues(reports: ReplacementReports): Promise<void> {
    await this.confirmUnresolved(reports.secrets.unresolved.size, 'secret placeholder')
    await this.confirmUnresolved(reports.substitutions.unresolved.size, 'substitution value')
    await this.confirmUnused(reports.secrets.unused.size, 'secret placeholder')
    await this.confirmUnused(reports.substitutions.unused.size, 'substitution value')
    await this.confirmMultiple(reports.secrets.multiple.size, 'secret placeholder')
    await this.confirmMultiple(reports.substitutions.multiple.size, 'substitution value')
  }

  /** Prompt the user to continue if any values could not be replaced; errors on refusal. */
  private async confirmUnresolved(count: number, noun: string): Promise<void> {
    if (count === 0 || this.dryRun) return
    const confirmed = await this.confirm(`${count} ${noun}(s) could not be replaced. Continue anyway?`)
    if (!confirmed) {
      return this.abort()
    }
  }

  /**
   * Tell the user how many entities will be skipped for an unresolved dependency, and let them see which or
   * cancel before anything is imported. Under `--dry-run` and `--force` there is no prompt, so it only reports.
   */
  private async confirmUnresolvedDependencies(options: {
    record?: ImportRecord
    reporter: ImportReporter
    skipped: SkippedEntities
  }): Promise<void> {
    const {record, reporter, skipped} = options
    if (skipped.size === 0) {
      return
    }

    const dependencies = new Set<string>()
    const lines: string[] = []
    for (const {kind, label, unresolved} of skipped.values()) {
      for (const {dependency, reason} of unresolved) {
        dependencies.add(`${dependency.kind}\0${dependency.id}`)
        lines.push(`Unresolved ${dependency.kind} dependency "${dependency.id}" in ${kind} "${label}" - ${reason}`)
      }
    }

    // Without a prompt there is nothing to decide, and the table printed after the summary lists the same entities.
    if (this.dryRun || this.flags.force) {
      for (const line of lines) {
        reporter.toTerminalAndLog(line)
      }

      return
    }

    reporter.toLog(lines)

    const dependencyNoun = dependencies.size === 1 ? 'dependency' : 'dependencies'
    const entityNoun = skipped.size === 1 ? 'entity' : 'entities'
    const message = `${skipped.size} ${entityNoun} will be skipped because of ${dependencies.size} unresolved ${dependencyNoun}.`

    let choice = await select<UnresolvedChoice>({choices: UNRESOLVED_CHOICES, message})
    if (choice === 'display') {
      this.logSkippedEntities(skipped, 'Entities that will be skipped due to unresolved dependencies:')
      choice = await select<UnresolvedChoice>({
        choices: UNRESOLVED_CHOICES.filter((option) => option.value !== 'display'),
        message,
      })
    }

    if (choice === 'cancel') {
      await reporter.close()
      await record?.finish()
      return this.abort()
    }
  }

  /** Prompt the user to continue if any values could not be replaced; errors on refusal. */
  private async confirmUnused(count: number, noun: string): Promise<void> {
    if (count === 0 || this.dryRun) return
    const confirmed = await this.confirm(`${count} ${noun}(s) were not used. Continue anyway?`)
    if (!confirmed) {
      return this.abort()
    }
  }

  private logAllReplacements(reporter: ImportReporter, source: string, reports: ReplacementReports): void {
    this.logReplacements(reporter, {source, type: 'secrets'}, reports.secrets)
    this.logReplacements(reporter, {source, type: 'substitutions'}, reports.substitutions)
  }

  /** Print a backup's restore hint after the run's summary, if one was taken. */
  private logBackupHint(backup: ImportRecordSummary | undefined): void {
    if (backup === undefined) {
      return
    }

    this.log('')
    for (const line of backup.hint) {
      this.log(line)
    }
  }

  /** Warn about anything one mapping file left unreplaced, unused or matched more than once. */
  private logReplacements(
    reporter: ImportReporter,
    options: {source: string; type: 'secrets' | 'substitutions'},
    report: ReplacementReport,
  ) {
    const {multiple, replaced, unresolved, unused} = report
    const {source, type} = options
    const noun = type === 'secrets' ? 'Secret' : 'Substitution'

    for (const placeholder of unresolved) {
      reporter.toTerminalAndLog(`${noun} ${placeholder} in ${source} was not replaced by --${type}-file`)
    }

    for (const from of unused) {
      reporter.toTerminalAndLog(`${noun} "${from}" in ${source} did not match anything`)
    }

    for (const from of multiple) {
      reporter.toTerminalAndLog(`${noun} "${from}" in ${source} matched more than once`)
    }

    reporter.toLog([...replaced].map((from) => `Replaced ${noun} "${from}" in ${source}`))
  }

  /**
   * Entities with an unresolved dependency are skipped rather than imported: an id from the
   * source hub left in place would otherwise be re-exported and re-imported as broken as the
   * id it was meant to replace, since node ids are global but only valid on their own hub.
   * Listed after the summary so they are not lost among the per-item output.
   */
  private logSkippedEntities(skipped: SkippedEntities, heading: string): void {
    if (skipped.size === 0) {
      return
    }

    const rows = [...skipped.values()].flatMap(({kind, label, unresolved}) =>
      unresolved.map(({dependency, reason}) => [`${kind}\n${label}`, `${dependency.kind}\n${dependency.id}`, reason]),
    )

    this.log('')
    this.log(`${this.dryRun ? '[dry-run] ' : ''}${heading}`)
    this.log(
      renderTable(
        [
          {label: 'Entity', neverDrop: true, width: 40},
          {autoWidth: true, label: 'Dependency', neverDrop: true},
          {label: 'Reason', width: 40},
        ],
        rows,
        (row) => row,
      ),
    )
  }

  /**
   * Open this run's backup: disabled for `--dry-run` and `--no-backup`, otherwise
   * prepares the backup directory and its journal before anything is imported. A
   * failure here (e.g. a non-empty `--backup-dir`) aborts the command, so a
   * backup is never silently skipped.
   */
  private async openRecord(entityKind: EntityKind): Promise<ImportRecord> {
    const flags = this.flags as ImportFlagValues
    if (this.dryRun || flags.backup === false) {
      return ImportRecord.disabled()
    }

    const {hubId, name: profile, token} = this.profile

    try {
      return await ImportRecord.open({
        argv: redactArgv(this.argv),
        cliVersion: this.config.version,
        commandId: this.id ?? entityKind,
        entityKind,
        format: 'ndjson',
        hubId,
        overrideDir: flags['backup-dir'],
        profile,
        snapshot: createSnapshotter(token, hubId),
      })
    } catch (error) {
      return this.error(
        `Could not prepare the backup directory: ${error instanceof Error ? error.message : String(error)}. Re-run with --no-backup to import without one, or choose a different --backup-dir.`,
      )
    }
  }

  private openReporter(header: string): ImportReporter {
    return ImportReporter.open({
      header,
      logFile:
        (this.flags as ImportFlagValues)['log-file'] ?? getDefaultLogFilePath(this.profile.name, this.id ?? 'import'),
      mode: this.dryRun ? 'dry-run' : 'live',
      stderr: (message) => this.logToStderr(message),
    })
  }

  private parseItems<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    /** The raw contents of the input data to parse. */
    contents: string,
    /** The source of the contents. Either "the provided contents" or a file path. For reporting. */
    source: string,
    entityNoun: string,
  ): I[] {
    let items: I[]
    try {
      items = def.parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (items.length === 0) {
      return this.error(`No ${entityNoun}s found in ${source}`)
    }

    return items
  }

  /**
   * Resolve `--file`, apply the mapping-file transform to its contents and parse
   * the result — the prologue every import path shares, before they diverge on
   * how the items are imported and reported. Returns the same `transform` so a
   * dependency-aware import can apply it to dependency files too, accumulating
   * into the same `tracker`. Substitutions are applied before secrets so
   * `onSubstituted` (used for `--substitutions-output`) sees content that is
   * substituted but not yet secret-replaced.
   */
  private async prepare<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    entityNoun: string,
    options?: {onSubstituted?: (contents: string, source: ContentSource) => Promise<void> | void},
  ): Promise<PreparedImport<I>> {
    const {source, value: rawContents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const substitutions = await this.resolveSubstitutions()
    const secrets = await this.resolveSecrets()
    const tracker = createReplacementTracker()
    const transform = createMappingTransform(secrets, substitutions, tracker, options?.onSubstituted)

    const items = this.parseItems(def, await transform(rawContents, {path: source}), source, entityNoun)

    return {items, secrets, source, substitutions, tracker, transform}
  }

  /**
   * Resolve `--substitutions-output`, or `undefined` when it is not set. Errors when used without
   * `--dry-run`, since it previews an intermediate replacement stage rather than running the
   * import. Prepares the directory once up front so later writes (main file, then any dependency
   * files) never re-validate an already-prepared, now non-empty directory.
   */
  private async prepareSubstitutionsOutput(): Promise<string | undefined> {
    const flags = this.flags as ImportFlagValues
    const outdir = flags['substitutions-output']
    if (outdir === undefined) {
      return undefined
    }

    if (!(flags['dry-run'] ?? false)) {
      return this.error('The --substitutions-output flag can only be used with --dry-run')
    }

    try {
      await prepareOutputDir(outdir)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : 'Could not prepare the substitutions output directory')
    }

    return outdir
  }

  /** Report what a single `ImportRecord.snapshot` call captured, or failed to. A no-op when disabled. */
  private reportSnapshot(reporter: ImportReporter, outcome: Awaited<ReturnType<ImportRecord['snapshot']>>): void {
    // Each written file is labelled with its own kind — a snapshot call can back up more than
    // just the stage's own kind (e.g. a merged, previously-unreported kind growing in size).
    for (const file of outcome.written) {
      reporter.toTerminalAndLog(`Backed up ${file.count} ${file.kind}(s) that will be overwritten or reused`)
    }

    for (const ref of outcome.missing) {
      reporter.toTerminalAndLog(
        `Could not back up ${ref.kind} "${ref.id}" before overwriting it (it may already be gone)`,
      )
    }
  }

  /**
   * Resolve an optional mapping-file flag into its parsed `{from, to}` mappings.
   * Read as a plain file path (never prompted, and never required just because
   * `--force` is set) since a mapping file is optional either way.
   */
  private async resolveMappingFile(
    flagName: 'secrets-file' | 'substitutions-file',
    parse: (contents: string) => Mapping[],
  ): Promise<Mapping[]> {
    const path = (this.flags as ImportFlagValues)[flagName]
    if (path === undefined) {
      return []
    }

    let contents: string
    try {
      contents = await readFile(path, 'utf8')
    } catch {
      return this.error(`Could not read file at "${path}"`)
    }

    try {
      return parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse the ${flagName}`)
    }
  }

  private resolveSecrets(): Promise<Mapping[]> {
    return this.resolveMappingFile('secrets-file', parseSecretsFile)
  }

  private resolveSubstitutions(): Promise<Mapping[]> {
    return this.resolveMappingFile('substitutions-file', parseSubstitutionsFile)
  }

  /**
   * Remap the main entities' references and work out which are blocked. References the pre-import scan already
   * covered are not recorded again; the rest were only discovered by running, and are reported as they are found.
   */
  private rewriteMainItems<I, E extends {id: string}, C, U>(
    items: I[],
    options: {
      announce: boolean
      def: ImporterDefinition<I, E, C, U>
      entityNoun: string
      idMap: IdMap
      knownUnresolved: Map<unknown, UnresolvedReference[]>
      outcomeBySourceId: Map<string, ImportOutcome>
      reporter: ImportReporter
      rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
      skipped: SkippedEntities
    },
  ): {blocked: Map<I, EntityRef[]>; rewritten: I[]} {
    const {announce, def, entityNoun, idMap, knownUnresolved, outcomeBySourceId, reporter, skipped} = options
    const blocked = new Map<I, EntityRef[]>()

    const rewritten = items.map((item) => {
      const {unmapped, value} =
        options.rewriteDependencies?.(item, idMap) ?? rewriteItemReferences(item, idMap, def.sourceId(item))
      const known = knownUnresolved.get(item)
      for (const ref of known === undefined ? unmapped : []) {
        const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
        recordSkipped(skipped, {kind: entityNoun, label: def.label(value)}, {dependency: ref, reason})
        if (announce) {
          reporter.toTerminalAndLog(
            `Unresolved ${ref.kind} dependency "${ref.id}" in ${entityNoun} "${def.label(value)}" - ${reason}`,
          )
        }
      }

      const refs = known ?? unmapped
      if (refs.length > 0) {
        blocked.set(value, refs)
      }

      return value
    })

    return {blocked, rewritten}
  }

  /** Plan and snapshot the existing entities a batch of items would overwrite or reuse, and report the outcome. */
  private async snapshotOverwrites<I, E extends {id: string}, C, U>(options: {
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
    await this.snapshotPlanned({existingEntities: [...overwrites, ...reuses], kind: def.kind, record, reporter})
  }

  /**
   * Snapshot the existing entities a stage is about to overwrite or reuse, showing progress on the
   * stage's spinner (or one of its own when the caller has none) and reporting what was captured.
   */
  private async snapshotPlanned(options: {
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
      this.reportSnapshot(reporter, outcome)
    } finally {
      ownSpinner?.stop()
      reporter.attachSpinner(spinner)
    }
  }

  /**
   * Build the `onSubstituted` callback passed to `prepare()`/the transform, or `undefined` when
   * `--substitutions-output` was not set. The same callback is used for the main file (via `prepare()`)
   * and every dependency file (via `transformContents`), naming the output file from `source`.
   */
  private substitutionsOutputWriter(
    outdir: string | undefined,
    entityNoun: string,
  ): ((contents: string, source: ContentSource) => Promise<void>) | undefined {
    if (outdir === undefined) {
      return undefined
    }

    return (contents, source) => {
      const filename =
        source.entityKind === undefined
          ? deriveMainFilename(source.path, entityNoun)
          : `${ENTITY_FILE_BASENAME[source.entityKind]}.${source.extension ?? 'json'}`
      return this.writeSubstitutionOutputFile(outdir, filename, contents)
    }
  }

  /** Write one `--substitutions-output` file and report it on stderr. */
  private async writeSubstitutionOutputFile(outdir: string, filename: string, contents: string): Promise<void> {
    const file = join(outdir, filename)
    await writeFile(file, contents, 'utf8')
    this.logToStderr(`[dry-run] Wrote substituted contents to ${file}`)
  }
}
