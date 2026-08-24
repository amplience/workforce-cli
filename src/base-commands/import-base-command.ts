import {Command, Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

import type {EntityKind, EntityRef} from '../lib/dependencies/entity-kinds.js'
import type {IdMap} from '../lib/import/id-map.js'
import type {ImportPlan} from '../lib/import/import-plan.js'
import type {ImporterDefinition, ImportOutcome} from '../lib/import/importer.js'
import type {Stage} from '../lib/import/orchestrate.js'
import type {SecretMapping} from '../lib/import/secrets-file.js'
import type {Spinner} from '../lib/progress.js'
import type {ImportActionCounts} from '../types/import.js'

import {createResolvers} from '../commands/shared/dependencies.service.js'
import {buildDependencyStages} from '../commands/shared/import-transports.service.js'
import {defaultBackupDir} from '../lib/backup/backup-dir.js'
import {assertBackupDirUsable, createBackupDir, writeBackup} from '../lib/backup/backup.js'
import {Journal} from '../lib/backup/journal.js'
import {ENTITY_FILE_BASENAME} from '../lib/dependencies/entity-kinds.js'
import {collectReferences} from '../lib/dependencies/extract-references.js'
import {redactArgv} from '../lib/error-report.js'
import {FileLogger} from '../lib/file-logger.js'
import {emitActionLog} from '../lib/import/action-log.js'
import {countsLine, emptyCounts} from '../lib/import/counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from '../lib/import/engine.js'
import {isDryRunPlaceholderId, unresolvedId} from '../lib/import/id-map.js'
import {overwrittenRefs, renderPlan, totalCounts} from '../lib/import/import-plan.js'
import {orchestrate} from '../lib/import/orchestrate.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {rewriteItemReferences} from '../lib/import/rewrite-references.js'
import {applySecrets, parseSecretsFile} from '../lib/import/secrets-file.js'
import {input} from '../lib/prompts.js'
import {findSecretPlaceholders} from '../lib/secret-placeholder.js'
import {renderKeyValueTable} from '../lib/table.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

/** The flags shared by every import command. Spread into a subclass's `static flags`. */
export const importFlags = {
  'backup-dir': Flags.string({
    description:
      'Directory to write the pre-import backup to (defaults to ~/.amplience/workforce/backups/<hub>/<timestamp>)',
    exclusive: ['no-backup'],
    required: false,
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
    description: 'Append the action log to this file, in addition to writing it to stderr',
    required: true,
  }),
  'no-backup': Flags.boolean({
    description: 'Skip the pre-import backup. Entities this import overwrites will not be recoverable',
    required: false,
  }),
  'secrets-file': Flags.string({
    description: 'Path to a JSON file mapping placeholder tokens to real secret values',
    required: false,
  }),
}

type ImportFlagValues = {
  'backup-dir'?: string
  'dry-run'?: boolean
  file?: string
  force?: boolean
  'log-file'?: string
  'no-backup'?: boolean
  'secrets-file'?: string
}

/** A generic single-entity import summary. */
export type GenericImportSummary = {
  counts: ImportActionCounts
  dryRun: boolean
  outcomes: ImportOutcome[]
  total: number
}

/** A combined import summary: the entities plus any dependencies imported alongside them. */
export type DependencyImportSummary = {
  counts: ImportActionCounts
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  total: number
}

export function outcomeLinePrefix(dryRun: boolean): string {
  return dryRun ? '[dry-run] ' : ''
}

/** Human-readable result lines for a single processed item. */
export function formatOutcomeLines(label: string, kind: string, outcome: ImportOutcome, dryRun: boolean): string[] {
  const prefix = outcomeLinePrefix(dryRun)
  switch (outcome.action) {
    case 'created': {
      // The new id is the only handle on an entity this run brought into
      // existence, since a create has no prior state in the backup.
      const id =
        outcome.targetId === undefined || isDryRunPlaceholderId(outcome.targetId) ? '' : ` (${outcome.targetId})`
      return [`${prefix}Created ${kind} "${label}"${id}`]
    }

    case 'failed': {
      return [`${prefix}Failed to import ${kind} "${label}": ${outcome.error ?? 'unknown error'}`]
    }

    case 'none': {
      return [`${prefix}Reused existing ${kind} "${label}"`]
    }

    case 'skipped': {
      return [`${prefix}Skipped ${kind} "${label}"${outcome.reason ? ` (${outcome.reason})` : ''}`]
    }

    case 'updated': {
      return [`${prefix}Updated ${kind} "${label}"`]
    }
  }
}

function plural(count: number, singular: string, many = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : many}`
}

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

function markMissingDependencies<I, E extends {id: string}, C, U>(
  items: I[],
  def: ImporterDefinition<I, E, C, U>,
  dependencyReferences: ((item: I) => EntityRef[]) | undefined,
  idMap: IdMap,
): void {
  for (const item of items) {
    const refs = dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item))
    for (const ref of refs) {
      if (ref.kind !== 'ai-model' && !idMap.has(ref.id)) {
        idMap.set(ref.id, unresolvedId(ref.id))
      }
    }
  }
}

/**
 * A base command for entity imports. Provides the shared flags and the shape
 * every import follows: plan what will change, confirm it, back up the entities
 * that will be overwritten, then apply — so an importer definition never threads
 * `dryRun`, the backup or the run state itself.
 */
export abstract class ImportBaseCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  private backupDir?: string
  private journal?: Journal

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
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
  }): Promise<DependencyImportSummary> {
    const {def, dir, entityNoun} = options
    const {hubId, token} = this.profile
    const flags = this.flags as ImportFlagValues
    const dryRun = flags['dry-run'] ?? false

    const {source, value: rawContents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const secrets = await this.resolveSecrets()
    const {contents, replacedSecrets, unresolvedSecrets} = this.applySecretsAndWarn(
      rawContents,
      secrets,
      source,
      dryRun,
    )
    const items = this.parseItems(def, contents, source, entityNoun)

    await this.prepareBackup(dryRun)

    const seeds = items.flatMap(
      (item) => options.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item)),
    )

    const allUnresolvedSecrets = [...unresolvedSecrets]
    const depSecretLogLines: string[] = []

    const stages = await buildDependencyStages(token, hubId, dir, {
      onReplacedSecrets(placeholders, filePath) {
        depSecretLogLines.push(
          ...placeholders.map((s) => `${outcomeLinePrefix(dryRun)}Replaced secret placeholder "${s}" in ${filePath}`),
        )
      },
      onUnresolvedPlaceholders: (placeholders, filePath) => {
        allUnresolvedSecrets.push(...placeholders)
        for (const placeholder of placeholders) {
          const message = `${outcomeLinePrefix(dryRun)}Placeholder ${placeholder} in ${filePath} was not replaced by --secrets-file`
          this.logToStderr(message)
          depSecretLogLines.push(message)
        }
      },
      secrets,
      seeds,
    })

    await this.confirmUnresolvedSecrets(allUnresolvedSecrets, dryRun)

    if (!dryRun) {
      const plan = await this.planWithDependencies({...options, items, stages})
      await this.confirmAndBackup(plan, source)
    }

    this.logToStderr(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) and their dependencies from ${source}...`,
    )

    const log = FileLogger.open(
      flags['log-file'],
      `${outcomeLinePrefix(dryRun)}import ${items.length} ${entityNoun}(s) and dependencies from ${source}`,
    )
    log?.write(
      replacedSecrets.map((s) => `${outcomeLinePrefix(dryRun)}Replaced secret placeholder "${s}" in ${source}`),
    )
    log?.write(depSecretLogLines)

    const {
      idMap,
      outcomeBySourceId,
      stages: stageResults,
    } = await orchestrate(stages, {
      dryRun,
      onResult: (kind, outcome, spinner) => {
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(outcome.label ?? '', kind, outcome, dryRun),
          log,
          spinner,
        })
        this.journal?.record({...outcome, kind})
      },
      onStageStart: (kind, total) => {
        const message = `${outcomeLinePrefix(dryRun)}Importing ${total} ${kind}(s)...`
        this.logToStderr(message)
        log?.write([message])
      },
    })

    for (const stage of stageResults) {
      for (const outcome of stage.outcomes) {
        const label = outcome.label ?? outcome.sourceId ?? ''
        if (outcome.action === 'skipped' && outcome.reason !== undefined) {
          this.logToStderr(`${outcomeLinePrefix(dryRun)}Skipped ${stage.kind} "${label}" - ${outcome.reason}`)
        } else if (outcome.action === 'failed' && outcome.error !== undefined) {
          this.logToStderr(`${outcomeLinePrefix(dryRun)}Failed to import ${stage.kind} "${label}" - ${outcome.error}`)
        }
      }

      for (const ref of stage.unresolved) {
        const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
        this.logToStderr(
          `${outcomeLinePrefix(dryRun)}Unresolved ${ref.kind} dependency "${ref.id}" in ${stage.kind} "${ref.from}" - ${reason}`,
        )
      }
    }

    const rewritten = this.rewriteForImport({
      ...options,
      describeUnmapped: (ref) => unresolvedReason(outcomeBySourceId.get(ref.id)),
      idMap,
      items,
    })

    const {counts} = await this.runEngine(def, rewritten, {
      dryRun,
      label: (item) => `${outcomeLinePrefix(dryRun)}Importing ${entityNoun} "${def.label(item)}"`,
      onResult: (outcome, item, spinner) => {
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(def.label(item), entityNoun, outcome, dryRun),
          log,
          spinner,
        })
        this.journal?.record({...outcome, kind: def.kind, label: def.label(item)})
      },
    })

    await log?.close()
    this.journal?.complete()

    const dependencies: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const result: DependencyImportSummary = {counts, dependencies, dryRun, total: rewritten.length}

    this.log('')
    this.log(renderDependencyImportSummary(entityNoun, result))
    this.logRestoreHint(def.kind)

    return result
  }

  /** Resolve the dependencies directory, prompting in a TTY and erroring otherwise when omitted. */
  protected async resolveDependenciesDir(): Promise<string> {
    let dir = (this.flags as {'dependencies-dir'?: string})['dependencies-dir']
    if (dir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-dir flag is required when using --with-dependencies')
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
    const flags = this.flags as ImportFlagValues
    const dryRun = flags['dry-run'] ?? false

    const {source, value: rawContents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const secrets = await this.resolveSecrets()
    const {contents, replacedSecrets, unresolvedSecrets} = this.applySecretsAndWarn(
      rawContents,
      secrets,
      source,
      dryRun,
    )
    await this.confirmUnresolvedSecrets(unresolvedSecrets, dryRun)
    const items = this.parseItems(def, contents, source, entityNoun)

    await this.prepareBackup(dryRun)

    if (!dryRun) {
      const planned = await this.runEngine(def, items, {
        dryRun: true,
        label: (item) => `Planning ${entityNoun} "${def.label(item)}"`,
      })
      await this.confirmAndBackup(
        {kinds: [{counts: planned.counts, kind: entityNoun}], overwrites: overwrittenRefs(planned.outcomes)},
        source,
      )
    }

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) from ${source}...`)
    this.log('')

    const log = FileLogger.open(
      flags['log-file'],
      `${outcomeLinePrefix(dryRun)}import ${items.length} ${entityNoun}(s)`,
    )
    log?.write(
      replacedSecrets.map((s) => `${outcomeLinePrefix(dryRun)}Replaced secret placeholder "${s}" in ${source}`),
    )

    const {counts, outcomes} = await this.runEngine(def, items, {
      dryRun,
      label: (item) => `${outcomeLinePrefix(dryRun)}Importing ${entityNoun} "${def.label(item)}"`,
      onResult: (outcome, item, spinner) => {
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(def.label(item), entityNoun, outcome, dryRun),
          log,
          spinner,
        })
        this.journal?.record({...outcome, kind: def.kind, label: def.label(item)})
      },
    })

    await log?.close()
    this.journal?.complete()

    this.log('')
    this.log(`${outcomeLinePrefix(dryRun)}${countsLine(counts)}`)
    this.logRestoreHint(def.kind)

    return {counts, dryRun, outcomes, total: items.length}
  }

  /** Replace secrets in `contents` and warn about any placeholder left unresolved. */
  private applySecretsAndWarn(
    contents: string,
    secrets: SecretMapping[],
    source: string,
    dryRun: boolean = false,
  ): {contents: string; replacedSecrets: string[]; unresolvedSecrets: string[]} {
    const {replaced: replacedSecrets, result} = applySecrets(contents, secrets)
    const unresolvedSecrets = findSecretPlaceholders(result)
    for (const placeholder of unresolvedSecrets) {
      this.logToStderr(
        `${outcomeLinePrefix(dryRun)}Placeholder ${placeholder} in ${source} was not replaced by --secrets-file`,
      )
    }

    return {contents: result, replacedSecrets, unresolvedSecrets}
  }

  /**
   * Show what the run will change, warn that it cannot be undone, and capture the
   * entities it will overwrite. Aborts before any mutation if the user declines
   * or the backup cannot be written.
   */
  private async confirmAndBackup(plan: ImportPlan, source: string): Promise<void> {
    const totals = totalCounts(plan.kinds)

    this.logToStderr('')
    this.logToStderr(renderPlan(plan.kinds))
    this.logToStderr('')
    this.logToStderr('Importing overwrites matching entities on the hub in place. This cannot be undone.')

    if (totals.created > 0) {
      this.logToStderr(
        `${plural(totals.created, 'entity', 'entities')} will be created. Creates are not covered by the backup - undoing one means deleting it.`,
      )
    }

    this.logToStderr(
      this.backupDir === undefined
        ? 'No backup will be taken (--no-backup).'
        : `A backup of ${plural(plan.overwrites.length, 'entity', 'entities')} will be written to:\n  ${this.backupDir}`,
    )
    this.logToStderr('')

    const confirmed = await this.confirm('Proceed with the import?')
    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    await this.takeBackup(plan.overwrites, source)
  }

  /** Prompt the user to continue if any secret placeholders remain unresolved; errors on refusal. */
  private async confirmUnresolvedSecrets(unresolvedSecrets: string[], dryRun: boolean = false): Promise<void> {
    if (unresolvedSecrets.length === 0 || dryRun) return
    const confirmed = await this.confirm(
      `${unresolvedSecrets.length} secret placeholder(s) could not be replaced. Continue anyway?`,
    )
    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }
  }

  /** Point the user at the backup this run took, and how to put it back. */
  private logRestoreHint(kind: string): void {
    if (this.backupDir === undefined) {
      return
    }

    this.logToStderr('')
    this.logToStderr(`Backup of the entities this import overwrote: ${this.backupDir}`)

    const basename = ENTITY_FILE_BASENAME[kind as EntityKind]
    if (basename === undefined) {
      return
    }

    const parts = [`${this.config.bin} ${this.id}`, `--file ${join(this.backupDir, `${basename}.jsonl`)}`]
    if (this.supportsDependencies()) {
      parts.push('--with-dependencies', `--dependencies-dir ${this.backupDir}`)
    }

    parts.push('--log-file <log-file>')
    this.logToStderr(`To restore it:\n  ${parts.join(' ')}`)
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
   * Plan a dependency-aware run by rehearsing every stage and then the entities
   * themselves. Nothing is mutated, so the same stages are replayed for real
   * against the hub state the plan was decided against.
   */
  private async planWithDependencies<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    dependencyReferences?: (item: I) => EntityRef[]
    entityNoun: string
    items: I[]
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
    stages: Stage[]
  }): Promise<ImportPlan> {
    const {def, entityNoun, stages} = options

    const {idMap, stages: stageResults} = await orchestrate(stages, {
      dryRun: true,
      verb: 'Planning',
    })

    const rewritten = this.rewriteForImport({...options, idMap})
    const planned = await this.runEngine(def, rewritten, {
      dryRun: true,
      label: (item) => `Planning ${entityNoun} "${def.label(item)}"`,
    })

    return {
      kinds: [...stageResults.map(({counts, kind}) => ({counts, kind})), {counts: planned.counts, kind: entityNoun}],
      overwrites: overwrittenRefs([...stageResults.flatMap((stage) => stage.outcomes), ...planned.outcomes]),
    }
  }

  /**
   * Settle where this run's backup will go and fail fast on an unusable
   * directory — before any planning work, and long before any mutation.
   */
  private async prepareBackup(dryRun: boolean): Promise<void> {
    const flags = this.flags as ImportFlagValues

    if (dryRun || flags['no-backup']) {
      return
    }

    const dir = flags['backup-dir'] ?? defaultBackupDir(this.profile.hubId)

    try {
      await assertBackupDirUsable(dir)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not use the backup directory "${dir}"`)
    }

    this.backupDir = dir
  }

  /**
   * Resolve the optional `--secrets-file` flag into its parsed `{from, to}` mappings.
   * Read as a plain file path (never prompted, and never required just because
   * `--force` is set) since a secrets file is optional either way.
   */
  private async resolveSecrets(): Promise<SecretMapping[]> {
    const path = (this.flags as ImportFlagValues)['secrets-file']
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
      return parseSecretsFile(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : 'Could not parse the secrets file')
    }
  }

  /** Remap each item's dependency references to their target-hub ids. */
  private rewriteForImport<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    dependencyReferences?: (item: I) => EntityRef[]
    /** When given, every reference that could not be remapped is reported with this reason. */
    describeUnmapped?: (ref: EntityRef) => string
    entityNoun: string
    idMap: IdMap
    items: I[]
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
  }): I[] {
    const {def, describeUnmapped, entityNoun, idMap, items} = options

    markMissingDependencies(items, def, options.dependencyReferences, idMap)
    const dryRun = (this.flags as ImportFlagValues)['dry-run'] ?? false

    return items.map((item) => {
      const {unmapped, value} =
        options.rewriteDependencies?.(item, idMap) ?? rewriteItemReferences(item, idMap, def.sourceId(item))

      if (describeUnmapped !== undefined) {
        for (const ref of unmapped) {
          this.logToStderr(
            `${outcomeLinePrefix(dryRun)}Unresolved ${ref.kind} dependency "${ref.id}" in ${entityNoun} "${def.label(value)}" - ${describeUnmapped(ref)}`,
          )
        }
      }

      return value
    })
  }

  /**
   * Run the import engine over `items`. With `dryRun` nothing is mutated, so
   * this doubles as the planning pass; the log and journal are only wired up for
   * the pass that applies changes.
   */
  private async runEngine<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    items: I[],
    options: {
      dryRun: boolean
      label: (item: I) => string
      onResult?: (outcome: ImportOutcome, item: I, spinner: Spinner) => void
    },
  ): Promise<{counts: ImportActionCounts; outcomes: ImportOutcome[]}> {
    const entities = await def.transport.list()
    const counts = emptyCounts()
    const ctx = {
      cache: new Map<string, ImportOutcome>(),
      dryRun: options.dryRun,
      idMap: new Map<string, string>(),
      importAmbiguous: findAmbiguousImportKeys(items, def.matchKey, def.sourceId),
      index: buildExistingIndex(entities, def.existingKey),
    }

    const outcomes = await forEachWithProgress<I, ImportOutcome>(items, {
      label: options.label,
      onResult: (outcome, item, _index, spinner) => options.onResult?.(outcome, item, spinner),
      process: (item) => importItem(def, item, ctx, counts),
    })

    return {counts, outcomes}
  }

  /** Whether this command can import dependencies alongside its entities. */
  private supportsDependencies(): boolean {
    return (this.ctor as {flags?: Record<string, unknown>}).flags?.['with-dependencies'] !== undefined
  }

  /**
   * Capture the current state of everything the run will overwrite. A failure
   * here aborts the run: importing without a backup is exactly what this
   * protects against.
   */
  private async takeBackup(overwrites: EntityRef[], source: string): Promise<void> {
    const dir = this.backupDir
    if (dir === undefined) {
      return
    }

    const {hubId, token} = this.profile

    try {
      await createBackupDir(dir)

      const result = await this.withProgress('Backing up entities this import will overwrite...', (update) =>
        writeBackup({
          context: {
            argv: redactArgv(this.argv),
            cliVersion: this.config.version,
            command: this.id ?? 'unknown',
            hubId,
            profile: this.profileName,
            source,
          },
          dir,
          onProgress: (resolved, queued) => update(`Backing up... ${resolved} captured, ${queued} queued`),
          resolvers: createResolvers(token, hubId),
          seeds: overwrites,
        }),
      )

      this.journal = Journal.open(dir)

      for (const ref of result.missing) {
        this.warn(`Could not back up ${ref.kind} "${ref.id}" because it could not be read.`)
      }

      this.logToStderr(`Backed up ${plural(result.total, 'entity', 'entities')} to ${dir}`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      this.error(
        `Could not write the backup to ${dir}: ${reason}\n\nNo changes have been made. Re-run with --no-backup to import without one.`,
      )
    }
  }
}
