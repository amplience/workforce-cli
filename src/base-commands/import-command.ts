import type {Command} from '@oclif/core'

import type {ImportResult, ImportSummary} from '../types/import.js'

import {FileLogger} from '../lib/file-logger.js'
import {emitActionLog} from '../lib/import/action-log.js'
import {forEachWithProgress} from '../lib/import/progress-loop.js'
import {countsLine, renderImportSummary, summarise} from '../lib/import/summary.js'
import {input} from '../lib/prompts.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

export type ImportNoun = {
  /**
   * Used only in the FileLogger header line (e.g. 'custom template' for 'custom template(s)').
   * Defaults to `singular` when omitted.
   */
  logSingular?: string
  plural: string
  singular: string
}

export type RunImportOptions<TItem, TResult extends ImportResult, TSummary> = {
  /** Extend or replace the base ImportSummary with extra fields (e.g. dependency counts). */
  buildSummary?: (base: ImportSummary<TResult>) => TSummary
  /** Produce the log lines for one result. No dryRun param — prefix is applied by emitActionLog. */
  formatResultLines: (result: TResult) => string[]
  items: TItem[]
  label: (item: TItem, index: number) => string
  noun: ImportNoun
  process: (item: TItem, index: number) => Promise<TResult>
  /** Custom renderer; defaults to renderImportSummary with a single noun row. */
  renderSummary?: (summary: TSummary) => string
  source: string
}

export abstract class BaseImportCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  protected get dryRun(): boolean {
    return Boolean((this.flags as Record<string, unknown>)['dry-run'])
  }

  protected get logFile(): string | undefined {
    return (this.flags as Record<string, unknown>)['log-file'] as string | undefined
  }

  protected async resolveImportItems<TItem>(options: {
    emptyMessage: (source: string) => string
    parse: (contents: string) => TItem[]
    promptMessage?: string
  }): Promise<{items: TItem[]; source: string}> {
    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () =>
        input({message: options.promptMessage ?? 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    let items: TItem[]
    try {
      items = options.parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (items.length === 0) {
      return this.error(options.emptyMessage(source))
    }

    return {items, source}
  }

  protected async runImport<TItem, TResult extends ImportResult, TSummary = ImportSummary<TResult>>(
    options: RunImportOptions<TItem, TResult, TSummary>,
  ): Promise<TSummary> {
    const {buildSummary, formatResultLines, items, label, noun, process, renderSummary, source} = options
    const {dryRun} = this
    const total = items.length
    const word = total === 1 ? noun.singular : noun.plural

    const log = FileLogger.open(
      this.logFile,
      `${dryRun ? 'dry run: ' : ''}import ${total} ${noun.logSingular ?? noun.singular}(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${word} from ${source}...`)
    this.log('')

    let results: TResult[]
    try {
      results = await forEachWithProgress<TItem, TResult>(items, {
        label,
        onResult: (result, _item, _index, spinner) =>
          emitActionLog({
            dryRun,
            failed: result.action === 'failed',
            lines: formatResultLines(result),
            log,
            spinner,
          }),
        process,
      })
    } finally {
      await log?.close()
    }

    const base = summarise(results, {dryRun})
    const summary = (buildSummary ? buildSummary(base) : base) as TSummary

    this.log('')
    this.log(
      renderSummary
        ? renderSummary(summary)
        : renderImportSummary(base, [[capitalise(noun.plural), countsLine(base.counts)]]),
    )

    return summary
  }
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
