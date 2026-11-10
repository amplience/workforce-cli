import type {Command} from '@oclif/core'

import {readFile} from 'node:fs/promises'

import type {ImportRecordSummary} from '../lib/backup/import-record.js'
import type {EntityKind, EntityRef} from '../lib/dependencies/entity-kinds.js'
import type {ContentSource, ContentTransform, ReplacementTracker} from '../lib/import/content-transform.js'
import type {IdMap} from '../lib/import/id-map.js'
import type {ImporterDefinition, ImportOutcome} from '../lib/import/importer.js'
import type {OrchestrationResult, Stage} from '../lib/import/orchestrate.js'
import type {ReplacementIssue} from '../lib/import/replacement-reports.js'
import type {UnresolvedScan} from '../lib/import/scan-unresolved.js'
import type {SkippedEntities} from '../lib/import/skipped-entities.js'
import type {Mapping} from '../lib/import/substitution-files.js'
import type {AllStagesImportSummary, DependencyImportSummary, GenericImportSummary} from '../types/import.js'
import type {ImportFlagValues} from './import-flags.js'

import {createSnapshotter} from '../commands/shared/backup.service.js'
import {buildAllStages, buildDependencyStages} from '../commands/shared/import-transports.service.js'
import {ImportRecord} from '../lib/backup/import-record.js'
import {prepareOutputDir} from '../lib/dependencies/dependency-writer.js'
import {collectReferences} from '../lib/dependencies/extract-references.js'
import {redactArgv} from '../lib/error-report.js'
import {getDefaultLogFilePath} from '../lib/file-logger.js'
import {createMappingTransform, createReplacementTracker} from '../lib/import/content-transform.js'
import {countsLine, emptyCounts} from '../lib/import/counts.js'
import {findAmbiguousImportKeys, importItem} from '../lib/import/engine.js'
import {loadIndex, orchestrate} from '../lib/import/orchestrate.js'
import {createOrchestrationHooks} from '../lib/import/orchestration-hooks.js'
import {countPlannedActions} from '../lib/import/plan.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {
  buildReplacementReports,
  logAllReplacements,
  multipleMatchIssues,
  replacementIssues,
} from '../lib/import/replacement-reports.js'
import {ImportReporter} from '../lib/import/reporter.js'
import {rewriteMainItems} from '../lib/import/rewrite-main-items.js'
import {scanUnresolvedReferences} from '../lib/import/scan-unresolved.js'
import {
  recordScannedItem,
  recordScannedStages,
  recordSkippedOutcomes,
  reportSkippedOutcomes,
  reportStageResults,
  scanDependencyImport,
  skippedEntityRows,
  summariseSkipped,
} from '../lib/import/skipped-entities.js'
import {snapshotOverwrites} from '../lib/import/snapshot.js'
import {parseSecretsFile, parseSubstitutionsFile} from '../lib/import/substitution-files.js'
import {createSubstitutionsOutputWriter} from '../lib/import/substitutions-output.js'
import {
  countsByKind,
  renderAllStagesImportSummary,
  renderDependencyImportSummary,
} from '../lib/import/summary-render.js'
import {input, select} from '../lib/prompts.js'
import {renderTable} from '../lib/table.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

/** The resolved input every import path starts from, before it diverges. */
type PreparedImport<I> = {
  items: I[]
  secrets: Mapping[]
  source: string
  substitutions: Mapping[]
  tracker: ReplacementTracker
  transform: ContentTransform
}

type UnresolvedChoice = 'cancel' | 'display' | 'import'

const UNRESOLVED_CHOICES: Array<{name: string; value: UnresolvedChoice}> = [
  {name: 'Display unresolved dependencies', value: 'display'},
  {name: 'Import entities with resolved dependencies only', value: 'import'},
  {name: 'Cancel import', value: 'cancel'},
]

/**
 * A base command for entity imports. Provides a generic `runImport` that resolves the
 * file, loads existing entities, confirms, runs the engine over each item with progress +
 * logging, and returns a summary — so an importer definition never threads `dryRun` or the
 * run state itself. The flags every import command shares live in `import-flags.ts`.
 */
export abstract class ImportBaseCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  protected get dryRun(): boolean {
    return this.flagValues['dry-run'] ?? false
  }

  private get flagValues(): ImportFlagValues {
    return this.flags as ImportFlagValues
  }

  private get importingLabel(): string {
    return this.dryRun ? 'Previewing import of' : 'Importing'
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
    const {secrets, substitutions, tracker, transform} = await this.buildTransform(
      this.substitutionsOutputWriter(substitutionsOutdir, 'entity'),
    )

    const stages = await buildAllStages(token, hubId, dir, {transformContents: transform})
    const total = stages.reduce((sum, stage) => sum + stage.items.length, 0)

    if (total === 0) {
      return this.error(`No entities found in ${dir}`)
    }

    const description = `${total} entities across ${stages.length} types from ${dir}`
    await this.confirmUnlessDryRun(`You are about to import ${description}. Are you sure?`)

    const reporter = this.openReporter(`import ${total} entities from ${dir}`)
    reporter.toTerminalAndLog(`${this.importingLabel} ${description}...`)

    await this.checkReplacements(reporter, dir, {secrets, substitutions, tracker})

    const skipped: SkippedEntities = new Map()
    const knownUnresolved = scanUnresolvedReferences(stages)
    recordScannedStages(skipped, stages, knownUnresolved)
    await this.confirmUnresolvedDependencies({reporter, skipped})

    const record = await this.openRecord(stages[0].def.kind as EntityKind)

    const {stages: stageResults} = await this.executeStages({
      knownUnresolved,
      record,
      reporter,
      resolveOnly: false,
      skipped,
      stages,
    })

    const backup = await this.finishRun(reporter, record)

    const result: AllStagesImportSummary = {backup, counts: countsByKind(stageResults), dryRun, total}
    this.logRunSummary(renderAllStagesImportSummary(result), skipped, backup)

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

    if (options.confirm ?? true) {
      const {toCreate, toSkip, toUpdate} = countPlannedActions(def, importable, {importAmbiguous, index, total})
      await this.confirmUnlessDryRun(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} ${entityNoun}(s). Are you sure?`,
      )
    }

    // A caller-supplied reporter is shared across multiple phases (e.g. dependencies then flows) and is
    // the caller's responsibility to close; otherwise this call owns its own header and lifecycle.
    const reporter = options.reporter ?? this.openReporter(`import ${total} ${entityNoun}(s)`)
    // A caller-supplied record spans multiple phases too (dependencies then the main entities); this call
    // only finishes (writes the manifest, closes the journal) the record it opened itself.
    const record = options.record ?? (await this.openRecord(def.kind as EntityKind))
    await snapshotOverwrites({def, importAmbiguous, index, items: importable, record, reporter})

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

    const referencesOf = (item: I): EntityRef[] =>
      options.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item))

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()

    const {items, secrets, source, substitutions, tracker, transform} = await this.prepare(def, entityNoun, {
      onSubstituted: this.substitutionsOutputWriter(substitutionsOutdir, entityNoun),
    })

    const description = `${items.length} ${entityNoun}(s)${resolveOnly ? '' : ' and their dependencies'}`
    await this.confirmUnlessDryRun(`You are about to import ${description}. Are you sure?`)

    const reporter = this.openReporter(`import ${description} from ${source}`)
    reporter.toTerminalAndLog(`${this.importingLabel} ${description} from ${source}...`)

    // Dependency files are only read for their labels when resolving without --with-dependencies -
    // their contents are never imported, so secrets/substitutions checking would only produce noise.
    const stages = await buildDependencyStages(token, hubId, dir, {
      seeds: items.flatMap((item) => referencesOf(item)),
      transformContents: resolveOnly ? undefined : transform,
    })

    // A mapping is only truly unused if it matched nothing in the main file or any
    // dependency file, so this is checked now that every source has been processed.
    await this.checkReplacements(reporter, source, {secrets, substitutions, tracker})

    const skipped: SkippedEntities = new Map()

    // Without --with-dependencies nothing in the dependency files is imported, so what can't be resolved
    // is only known once they have been matched against the target hub (read-only), further below.
    const knownUnresolved: UnresolvedScan = resolveOnly
      ? new Map()
      : scanDependencyImport(stages, items, entityNoun, (item) => ({
          label: def.label(item),
          references: referencesOf(item),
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
    } = await this.executeStages({knownUnresolved, record, reporter, resolveOnly, skipped, stages})

    const {blocked, rewritten} = rewriteMainItems(items, {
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

    reportSkippedOutcomes(reporter, entityNoun, summary.outcomes)
    recordSkippedOutcomes(skipped, entityNoun, summary.outcomes)

    reporter.toTerminalAndLog(`Imported ${summary.total} ${entityNoun}(s): ${countsLine(summary.counts)}`)

    const backup = await this.finishRun(reporter, record)

    const result: DependencyImportSummary = {
      backup,
      counts: summary.counts,
      dependencies: countsByKind(stageResults),
      dryRun,
      total: summary.total,
    }
    this.logRunSummary(renderDependencyImportSummary(entityNoun, result), skipped, backup)

    return result
  }

  /** Resolve the dependencies directory, prompting in a TTY and erroring otherwise when omitted. */
  protected async resolveDependenciesDir(): Promise<string> {
    const flagValue = (this.flags as {'dependencies-dir'?: string})['dependencies-dir']?.trim()
    if (flagValue) return flagValue

    if (!process.stderr.isTTY) {
      return this.error('The --dependencies-dir flag is required')
    }

    const dir = await input({
      message: 'Directory to read dependencies from',
      validate: (value) => value.trim() !== '' || 'A dependencies directory is required',
    })
    return dir.trim()
  }

  protected async runImport<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    entityNoun: string
  }): Promise<GenericImportSummary> {
    const {def, entityNoun} = options

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()

    const {items, secrets, source, substitutions, tracker} = await this.prepare(def, entityNoun, {
      onSubstituted: this.substitutionsOutputWriter(substitutionsOutdir, entityNoun),
    })

    this.log(`${this.importingLabel} ${items.length} ${entityNoun}(s) from ${source}...`)
    this.log('')

    const reporter = this.openReporter(`import ${items.length} ${entityNoun}(s)`)

    await this.confirmIssues(multipleMatchIssues(tracker))

    logAllReplacements(reporter, source, buildReplacementReports(tracker, secrets, substitutions))

    const summary = await this.importParsed(def, items, {entityNoun, reporter})

    reportSkippedOutcomes(reporter, entityNoun, summary.outcomes)
    await reporter.close()

    const skipped: SkippedEntities = new Map()
    recordSkippedOutcomes(skipped, entityNoun, summary.outcomes)

    this.log('')
    this.log(reporter.format(countsLine(summary.counts)))
    this.logSkippedEntities(skipped, 'Entities skipped:')
    this.logBackupHint(summary.backup)

    return summary
  }

  private async buildTransform(onSubstituted?: (contents: string, source: ContentSource) => Promise<void> | void) {
    const substitutions = await this.resolveMappingFile('substitutions-file', parseSubstitutionsFile)
    const secrets = await this.resolveMappingFile('secrets-file', parseSecretsFile)
    const tracker = createReplacementTracker()
    const transform = createMappingTransform(secrets, substitutions, tracker, onSubstituted)

    return {secrets, substitutions, tracker, transform}
  }

  /** Confirm the replacement issues of the mapping files, once every source has been processed, then log them. */
  private async checkReplacements(
    reporter: ImportReporter,
    source: string,
    mappings: {secrets: Mapping[]; substitutions: Mapping[]; tracker: ReplacementTracker},
  ): Promise<void> {
    const reports = buildReplacementReports(mappings.tracker, mappings.secrets, mappings.substitutions)
    await this.confirmIssues(replacementIssues(reports))
    logAllReplacements(reporter, source, reports)
  }

  /** Prompt the user to continue for each issue; errors on refusal. */
  private async confirmIssues(issues: ReplacementIssue[]): Promise<void> {
    for (const {message} of issues) {
      await this.confirmUnlessDryRun(message)
    }
  }

  /** Prompt the user to continue, unless this is a dry run; errors on refusal. */
  private async confirmUnlessDryRun(message: string): Promise<void> {
    if (this.dryRun) return
    const confirmed = await this.confirm(message)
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

    const {dependencyCount, lines} = summariseSkipped(skipped)

    // Without a prompt there is nothing to decide, and the table printed after the summary lists the same entities.
    if (this.dryRun || this.flagValues.force) {
      for (const line of lines) {
        reporter.toTerminalAndLog(line)
      }

      return
    }

    reporter.toLog(lines)

    const dependencyNoun = dependencyCount === 1 ? 'dependency' : 'dependencies'
    const entityNoun = skipped.size === 1 ? 'entity' : 'entities'
    const message = `${skipped.size} ${entityNoun} will be skipped because of ${dependencyCount} unresolved ${dependencyNoun}.`

    let choice = await select<UnresolvedChoice>({choices: UNRESOLVED_CHOICES, message})
    if (choice === 'display') {
      this.logSkippedEntities(skipped, 'Entities that will be skipped due to unresolved dependencies:')
      choice = await select<UnresolvedChoice>({
        choices: UNRESOLVED_CHOICES.filter((option) => option.value !== 'display'),
        message,
      })
    }

    if (choice === 'cancel') {
      await this.finishRun(reporter, record)
      return this.abort()
    }
  }

  /** Run the staged import, then report each stage's skipped and failed items. */
  private async executeStages(options: {
    knownUnresolved: UnresolvedScan
    record: ImportRecord
    reporter: ImportReporter
    resolveOnly: boolean
    skipped: SkippedEntities
    stages: Stage[]
  }): Promise<OrchestrationResult> {
    const {knownUnresolved, record, reporter, resolveOnly, skipped, stages} = options

    const result = await orchestrate(stages, {
      dryRun: this.dryRun,
      knownUnresolved,
      ...createOrchestrationHooks({record, reporter, resolveOnly}),
      resolveOnly,
    })

    reportStageResults(reporter, result.stages, result.outcomeBySourceId, skipped)

    return result
  }

  /** Close the run's reporter, then finish its backup record (when it has one). */
  private async finishRun(reporter: ImportReporter, record?: ImportRecord): Promise<ImportRecordSummary | undefined> {
    await reporter.close()
    return record?.finish()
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

  /** Print the run's summary table, the entities it skipped, and its backup's restore hint. */
  private logRunSummary(summary: string, skipped: SkippedEntities, backup: ImportRecordSummary | undefined): void {
    this.log('')
    this.log(summary)
    this.logSkippedEntities(skipped, 'Entities skipped:')
    this.logBackupHint(backup)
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

    this.log('')
    this.log(`${this.dryRun ? '[dry-run] ' : ''}${heading}`)
    this.log(
      renderTable(
        [
          {label: 'Entity', neverDrop: true, width: 40},
          {autoWidth: true, label: 'Dependency', neverDrop: true},
          {label: 'Reason', width: 40},
        ],
        skippedEntityRows(skipped),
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
    const flags = this.flagValues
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
      logFile: this.flagValues['log-file'] ?? getDefaultLogFilePath(this.profile.name, this.id ?? 'import'),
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
   * the result — the prologue every single-file import path shares, before they diverge on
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

    const {secrets, substitutions, tracker, transform} = await this.buildTransform(options?.onSubstituted)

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
    const flags = this.flagValues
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

  /**
   * Resolve an optional mapping-file flag into its parsed `{from, to}` mappings.
   * Read as a plain file path (never prompted, and never required just because
   * `--force` is set) since a mapping file is optional either way.
   */
  private async resolveMappingFile(
    flagName: 'secrets-file' | 'substitutions-file',
    parse: (contents: string) => Mapping[],
  ): Promise<Mapping[]> {
    const path = this.flagValues[flagName]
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

  /**
   * Build the `onSubstituted` callback passed to `prepare()`/the transform, or `undefined` when
   * `--substitutions-output` was not set.
   */
  private substitutionsOutputWriter(
    outdir: string | undefined,
    entityNoun: string,
  ): ((contents: string, source: ContentSource) => Promise<void>) | undefined {
    if (outdir === undefined) {
      return undefined
    }

    return createSubstitutionsOutputWriter({entityNoun, logToStderr: (message) => this.logToStderr(message), outdir})
  }
}
