import {Command, Flags} from '@oclif/core'
import {readFile, writeFile} from 'node:fs/promises'
import {basename, join} from 'node:path'

import type {EntityRef} from '../lib/dependencies/entity-kinds.js'
import type {IdMap} from '../lib/import/id-map.js'
import type {ImporterDefinition, ImportOutcome} from '../lib/import/importer.js'
import type {Mapping, MappingApplyResult} from '../lib/import/substitution-files.js'
import type {ImportActionCounts} from '../types/import.js'

import {buildDependencyStages} from '../commands/shared/import-transports.service.js'
import {prepareOutputDir} from '../lib/dependencies/dependency-writer.js'
import {ENTITY_FILE_BASENAME} from '../lib/dependencies/entity-kinds.js'
import {collectReferences} from '../lib/dependencies/extract-references.js'
import {FileLogger} from '../lib/file-logger.js'
import {emitActionLog} from '../lib/import/action-log.js'
import {countsLine, emptyCounts} from '../lib/import/counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from '../lib/import/engine.js'
import {unresolvedId} from '../lib/import/id-map.js'
import {orchestrate} from '../lib/import/orchestrate.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {rewriteItemReferences} from '../lib/import/rewrite-references.js'
import {
  applyAndReport,
  findRemainingMappings,
  findUnusedMappings,
  parseSecretsFile,
  parseSubstitutionsFile,
} from '../lib/import/substitution-files.js'
import {input} from '../lib/prompts.js'
import {findSecretPlaceholders} from '../lib/secret-placeholder.js'
import {renderKeyValueTable} from '../lib/table.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

/** The flags shared by every import command. Spread into a subclass's `static flags`. */
export const importFlags = {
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

type ImportFlagValues = {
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
  secretsResult: MappingApplyResult
  source: string
  substitutions: Mapping[]
  substitutionsResult: MappingApplyResult
}

export function outcomeLinePrefix(dryRun: boolean): string {
  return dryRun ? '[dry-run] ' : ''
}

/** Human-readable result lines for a single processed item. */
export function formatOutcomeLines(label: string, kind: string, outcome: ImportOutcome, dryRun: boolean): string[] {
  const prefix = outcomeLinePrefix(dryRun)
  switch (outcome.action) {
    case 'created': {
      return [`${prefix}Created ${kind} "${label}"`]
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

  protected async importParsed<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    items: I[],
    options: {confirm?: boolean; entityNoun: string; log?: FileLogger},
  ): Promise<GenericImportSummary> {
    const {entityNoun} = options
    const {dryRun} = this
    const total = items.length

    const entities = await def.transport.list()
    const index = buildExistingIndex(entities, def.existingKey)
    const importAmbiguous = findAmbiguousImportKeys(items, def.matchKey, def.sourceId)

    if ((options.confirm ?? true) && !dryRun) {
      const toCreate = items.filter(
        (item) => !importAmbiguous.has(def.matchKey(item)) && index.get(def.matchKey(item)) === undefined,
      ).length
      const toUpdate = items.filter(
        (item) => !importAmbiguous.has(def.matchKey(item)) && index.get(def.matchKey(item)) !== undefined,
      ).length
      const toSkip = total - toCreate - toUpdate

      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} ${entityNoun}(s). Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    // A caller-supplied logger is shared across multiple phases (e.g. dependencies then flows) and is
    // the caller's responsibility to close; otherwise this call owns its own header and lifecycle.
    const log = options.log ?? this.openLog(`${outcomeLinePrefix(dryRun)}import ${total} ${entityNoun}(s)`)
    const counts = emptyCounts()
    const ctx = {
      cache: new Map<string, ImportOutcome>(),
      dryRun,
      idMap: new Map<string, string>(),
      importAmbiguous,
      index,
    }

    const outcomes = await forEachWithProgress<I, ImportOutcome>(items, {
      label: (item) => `${outcomeLinePrefix(dryRun)}Importing ${entityNoun} "${def.label(item)}"`,
      onResult: (outcome, item, _index, spinner) =>
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(def.label(item), entityNoun, outcome, dryRun),
          log,
          spinner,
        }),
      process: (item) => importItem(def, item, ctx, counts),
    })

    if (options.log === undefined) {
      await log?.close()
    }

    return {counts, dryRun, outcomes, total}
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
    rewriteDependencies?: (item: I, idMap: IdMap) => {unmapped: EntityRef[]; value: I}
  }): Promise<DependencyImportSummary> {
    const {def, dir, entityNoun} = options
    const {hubId, token} = this.profile
    const {dryRun} = this

    const {items, secrets, secretsResult, source, substitutions, substitutionsResult} = await this.prepare(
      def,
      entityNoun,
    )

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${items.length} ${entityNoun}(s) and their dependencies. Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    this.logToStderr(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) and their dependencies from ${source}...`,
    )

    const log = this.openLog(
      `${outcomeLinePrefix(dryRun)}import ${items.length} ${entityNoun}(s) and dependencies from ${source}`,
    )

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()
    if (substitutionsOutdir !== undefined) {
      await this.writeSubstitutionOutputFile(
        substitutionsOutdir,
        deriveMainFilename(source, entityNoun),
        substitutionsResult.result,
      )
    }

    const seeds = items.flatMap(
      (item) => options.dependencyReferences?.(item) ?? collectReferences(item, def.sourceId(item)),
    )

    const stages = await buildDependencyStages(token, hubId, dir, {
      onApplyReplacements(replacements, _filePath, type) {
        const replaced = type === 'secrets' ? secretsResult.replaced : substitutionsResult.replaced
        const unresolved = type === 'secrets' ? secretsResult.unresolved : substitutionsResult.unresolved
        const multiple = type === 'secrets' ? secretsResult.multiple : substitutionsResult.multiple
        for (const from of replacements.replaced) replaced.add(from)
        for (const placeholder of replacements.unresolved) unresolved.add(placeholder)
        for (const from of replacements.multiple) multiple.add(from)
      },
      onSubstitutedContents:
        substitutionsOutdir === undefined
          ? undefined
          : (contents, kind, extension) =>
              this.writeSubstitutionOutputFile(
                substitutionsOutdir,
                `${ENTITY_FILE_BASENAME[kind]}.${extension}`,
                contents,
              ),
      secrets,
      seeds,
      substitutions,
    })

    // A mapping is only truly unused if it matched nothing in the main file or any
    // dependency file, so derive it here from the union of everything replaced.
    const reports: ReplacementReports = {
      secrets: {
        multiple: secretsResult.multiple,
        replaced: secretsResult.replaced,
        unresolved: secretsResult.unresolved,
        unused: findUnusedMappings(secretsResult.replaced, secrets),
      },
      substitutions: {
        multiple: substitutionsResult.multiple,
        replaced: substitutionsResult.replaced,
        unresolved: substitutionsResult.unresolved,
        unused: findUnusedMappings(substitutionsResult.replaced, substitutions),
      },
    }

    await this.confirmReplacementIssues(reports)

    this.logAllReplacements(log, source, reports)

    const {
      idMap,
      outcomeBySourceId,
      stages: stageResults,
    } = await orchestrate(stages, {
      dryRun,
      onResult: (kind, outcome, spinner) =>
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(outcome.label ?? '', kind, outcome, dryRun),
          log,
          spinner,
        }),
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

    markMissingDependencies(items, def, options.dependencyReferences, idMap)

    const rewritten = items.map((item) => {
      const {unmapped, value} =
        options.rewriteDependencies?.(item, idMap) ?? rewriteItemReferences(item, idMap, def.sourceId(item))
      for (const ref of unmapped) {
        const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
        this.logToStderr(
          `${outcomeLinePrefix(dryRun)}Unresolved ${ref.kind} dependency "${ref.id}" in ${entityNoun} "${def.label(value)}" - ${reason}`,
        )
      }

      return value
    })

    const summary = await this.importParsed(def, rewritten, {confirm: false, entityNoun, log})

    await log?.close()

    const dependencies: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const result: DependencyImportSummary = {counts: summary.counts, dependencies, dryRun, total: summary.total}

    this.log('')
    this.log(renderDependencyImportSummary(entityNoun, result))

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
    const {dryRun} = this

    const {items, secretsResult, source, substitutionsResult} = await this.prepare(def, entityNoun)

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) from ${source}...`)
    this.log('')

    const log = this.openLog(`${outcomeLinePrefix(dryRun)}import ${items.length} ${entityNoun}(s)`)

    const substitutionsOutdir = await this.prepareSubstitutionsOutput()
    if (substitutionsOutdir !== undefined) {
      await this.writeSubstitutionOutputFile(
        substitutionsOutdir,
        deriveMainFilename(source, entityNoun),
        substitutionsResult.result,
      )
    }

    await this.confirmMultiple(substitutionsResult.multiple.size, 'substitution value')
    await this.confirmMultiple(secretsResult.multiple.size, 'secret placeholder')

    this.logAllReplacements(log, source, {secrets: secretsResult, substitutions: substitutionsResult})

    const summary = await this.importParsed(def, items, {entityNoun, log})

    await log?.close()

    this.log('')
    this.log(`${outcomeLinePrefix(dryRun)}${countsLine(summary.counts)}`)

    return summary
  }

  /** Prompt the user to continue if any values matched more than once; errors on refusal. */
  private async confirmMultiple(count: number, noun: string): Promise<void> {
    if (count === 0 || this.dryRun) return
    const confirmed = await this.confirm(
      `${count} ${noun}(s) matched more than once in the import data and will all be replaced. Continue anyway?`,
    )
    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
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
      return this.error('Aborted', {exit: 1})
    }
  }

  /** Prompt the user to continue if any values could not be replaced; errors on refusal. */
  private async confirmUnused(count: number, noun: string): Promise<void> {
    if (count === 0 || this.dryRun) return
    const confirmed = await this.confirm(`${count} ${noun}(s) were not used. Continue anyway?`)
    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }
  }

  private logAllReplacements(log: FileLogger | undefined, source: string, reports: ReplacementReports): void {
    this.logReplacements(log, {source, type: 'secrets'}, reports.secrets)
    this.logReplacements(log, {source, type: 'substitutions'}, reports.substitutions)
  }

  /** Warn about anything one mapping file left unreplaced, unused or matched more than once. */
  private logReplacements(
    log: FileLogger | undefined,
    options: {source: string; type: 'secrets' | 'substitutions'},
    report: ReplacementReport,
  ) {
    const {multiple, replaced, unresolved, unused} = report
    const {source, type} = options
    const prefix = outcomeLinePrefix(this.dryRun)

    const noun = type === 'secrets' ? 'Secret' : 'Substitution'

    for (const placeholder of unresolved) {
      const line = `${prefix}${noun} ${placeholder} in ${source} was not replaced by --${type}-file`
      this.logToStderr(line)
      log?.write([line])
    }

    for (const from of unused) {
      const line = `${prefix}${noun} "${from}" in ${source} did not match anything`
      this.logToStderr(line)
      log?.write([line])
    }

    for (const from of multiple) {
      const line = `${prefix}${noun} "${from}" in ${source} matched more than once`
      this.logToStderr(line)
      log?.write([line])
    }

    log?.write([...replaced].map((from) => `${prefix}Replaced ${noun} "${from}" in ${source}`))
  }

  private openLog(description: string): FileLogger | undefined {
    return FileLogger.open((this.flags as ImportFlagValues)['log-file'], description)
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
   * Resolve `--file`, apply the mapping files to its contents and parse the
   * result — the prologue every import path shares, before they diverge on how
   * the items are imported and reported. Substitutions are applied before secrets
   * so `--substitutions-output` can capture the substituted-but-not-secret-replaced
   * contents.
   */
  private async prepare<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    entityNoun: string,
  ): Promise<PreparedImport<I>> {
    const {source, value: rawContents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const substitutions = await this.resolveSubstitutions()
    const secrets = await this.resolveSecrets()

    const substitutionsResult = applyAndReport(rawContents, substitutions, findRemainingMappings)
    const secretsResult = applyAndReport(substitutionsResult.result, secrets, findSecretPlaceholders)

    const items = this.parseItems(def, secretsResult.result, source, entityNoun)

    return {items, secrets, secretsResult, source, substitutions, substitutionsResult}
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

  /** Write one `--substitutions-output` file and report it on stderr. */
  private async writeSubstitutionOutputFile(outdir: string, filename: string, contents: string): Promise<void> {
    const file = join(outdir, filename)
    await writeFile(file, contents, 'utf8')
    this.logToStderr(`${outcomeLinePrefix(true)}Wrote substituted contents to ${file}`)
  }
}
