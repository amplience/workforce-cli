import {Command, Flags} from '@oclif/core'

import type {ImporterDefinition, ImportOutcome} from '../lib/import/importer.js'
import type {ImportActionCounts} from '../types/import.js'

import {FileLogger} from '../lib/file-logger.js'
import {emitActionLog} from '../lib/import/action-log.js'
import {countsLine, emptyCounts} from '../lib/import/counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from '../lib/import/engine.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {input} from '../lib/prompts.js'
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
    required: false,
  }),
}

type ImportFlagValues = {'dry-run'?: boolean; file?: string; force?: boolean; 'log-file'?: string}

/** A generic single-entity import summary. */
export type GenericImportSummary = {
  counts: ImportActionCounts
  dryRun: boolean
  outcomes: ImportOutcome[]
  total: number
}

/** Human-readable result lines for a single processed item. */
export function formatOutcomeLines(label: string, kind: string, outcome: ImportOutcome, dryRun: boolean): string[] {
  const prefix = dryRun ? 'Would ' : ''
  switch (outcome.action) {
    case 'created': {
      return [`${prefix}${dryRun ? 'create' : 'Created'} ${kind} "${label}"`]
    }

    case 'failed': {
      return [`Failed to import ${kind} "${label}": ${outcome.error ?? 'unknown error'}`]
    }

    case 'none': {
      return [`Reused existing ${kind} "${label}"`]
    }

    case 'skipped': {
      return [`Skipped ${kind} "${label}"${outcome.reason ? ` (${outcome.reason})` : ''}`]
    }

    case 'updated': {
      return [`${prefix}${dryRun ? 'update' : 'Updated'} ${kind} "${label}"`]
    }
  }
}

/**
 * A base command for entity imports. Provides the shared flags and a generic
 * `runImport` that resolves the file, loads existing entities, confirms, runs the
 * engine over each item with progress + logging, and returns a summary — so an
 * importer definition never threads `dryRun` or the run state itself.
 */
export abstract class ImportBaseCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  protected async importParsed<I, E extends {id: string}, C, U>(
    def: ImporterDefinition<I, E, C, U>,
    items: I[],
    options: {confirm?: boolean; entityNoun: string; log?: FileLogger},
  ): Promise<GenericImportSummary> {
    const {entityNoun} = options
    const flags = this.flags as ImportFlagValues
    const dryRun = flags['dry-run'] ?? false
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
    const log =
      options.log ?? FileLogger.open(flags['log-file'], `${dryRun ? 'dry run: ' : ''}import ${total} ${entityNoun}(s)`)
    const counts = emptyCounts()
    const ctx = {
      cache: new Map<string, ImportOutcome>(),
      dryRun,
      idMap: new Map<string, string>(),
      importAmbiguous,
      index,
    }

    const outcomes = await forEachWithProgress<I, ImportOutcome>(items, {
      label: (item) => `Importing ${entityNoun} "${def.label(item)}"`,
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

  protected async runImport<I, E extends {id: string}, C, U>(options: {
    def: ImporterDefinition<I, E, C, U>
    entityNoun: string
  }): Promise<GenericImportSummary> {
    const {def, entityNoun} = options
    const flags = this.flags as ImportFlagValues
    const dryRun = flags['dry-run'] ?? false

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const items = this.parseItems(def, contents, source, entityNoun)

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${items.length} ${entityNoun}(s) from ${source}...`)
    this.log('')

    const summary = await this.importParsed(def, items, {entityNoun})

    this.log('')
    this.log(`${dryRun ? 'Dry run — ' : ''}${countsLine(summary.counts)}`)

    return summary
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
}
