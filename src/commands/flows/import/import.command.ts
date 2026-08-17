import {Flags} from '@oclif/core'

import type {ImportOutcome} from '../../../lib/import/importer.js'
import type {ImportActionCounts} from '../../../types/import.js'

import {formatOutcomeLines, ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {extractReferences} from '../../../lib/flow-export/extract-references.js'
import {rewriteFlowDefinition} from '../../../lib/flow-import/rewrite-references.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {orchestrate} from '../../../lib/import/orchestrate.js'
import {input} from '../../../lib/prompts.js'
import {FlowsImportSummary, renderFlowsImportSummary} from './import.presenter.js'
import {ImportFlow, parseFlows} from './import.service.js'
import {buildDependencyStages, buildFlowImporter} from './transports.service.js'

export default class FlowsImport extends ImportBaseCommand<typeof FlowsImport> {
  static description =
    'Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the entities each flow depends on.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.json --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description: 'Directory to read flow dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also import the entities each flow depends on, from --dependencies-dir',
    }),
  }

  async run(): Promise<FlowsImportSummary> {
    const {hubId, token} = this.profile
    const def = buildFlowImporter(token, hubId)
    const dryRun = this.flags['dry-run'] ?? false

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'flow'})
      return {dependencies: {}, dryRun: summary.dryRun, flows: summary.counts, total: summary.total}
    }

    const dir = await this.resolveDependenciesDir()

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const flows = this.parseFlowsContent(contents, source)

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${flows.length} flow(s) and their dependencies. Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    this.logToStderr(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${flows.length} flow(s) and their dependencies from ${source}...`,
    )

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${flows.length} flow(s) and dependencies from ${source}`,
    )

    const seeds = flows.flatMap((flow) => extractReferences(flow.flow))
    const stages = await buildDependencyStages(token, hubId, dir, seeds)
    const {idMap, stages: stageResults} = await orchestrate(stages, {
      dryRun,
      onResult: (kind, outcome, spinner) =>
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(outcome.label ?? '', kind, outcome, dryRun),
          log,
          spinner,
        }),
      onStageEnd: (kind, total) => {
        const message = `Imported ${total} ${kind}(s)`
        this.logToStderr(message)
        log?.write([message])
      },
      onStageStart: (kind, total) => {
        const message = `Importing ${total} ${kind}(s)...`
        this.logToStderr(message)
        log?.write([message])
      },
    })

    const outcomeBySourceId = new Map<string, ImportOutcome>()
    for (const stage of stageResults) {
      for (const outcome of stage.outcomes) {
        if (outcome.sourceId !== undefined) {
          outcomeBySourceId.set(outcome.sourceId, outcome)
        }

        const label = outcome.label ?? outcome.sourceId ?? ''
        if (outcome.action === 'skipped' && outcome.reason !== undefined) {
          this.logToStderr(`Skipped ${stage.kind} "${label}" - ${outcome.reason}`)
        } else if (outcome.action === 'failed' && outcome.error !== undefined) {
          this.logToStderr(`Failed to import ${stage.kind} "${label}" - ${outcome.error}`)
        }
      }
    }

    for (const flow of flows) {
      const {json, unmapped} = rewriteFlowDefinition(flow.flow, idMap)
      flow.flow = json
      for (const ref of unmapped) {
        const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
        this.logToStderr(`Unresolved ${ref.kind} dependency "${ref.id}" in flow "${flow.label}" - ${reason}`)
      }
    }

    const flowSummary = await this.importParsed(def, flows, {confirm: false, entityNoun: 'flow', log})

    await log?.close()

    const dependencies: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const summary: FlowsImportSummary = {dependencies, dryRun, flows: flowSummary.counts, total: flowSummary.total}

    this.log('')
    this.log(renderFlowsImportSummary(summary))

    return summary
  }

  private parseFlowsContent(contents: string, source: string): ImportFlow[] {
    let flows
    try {
      flows = parseFlows(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (flows.length === 0) {
      return this.error(`No flows found in ${source}`)
    }

    return flows
  }

  private async resolveDependenciesDir(): Promise<string> {
    let dir = this.flags['dependencies-dir']
    if (dir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-dir flag is required when using --with-dependencies')
      }

      dir = await input({message: 'Directory to read dependencies from'})
    }

    return dir
  }
}

/** Explain why a flow reference could not be mapped to a target-hub id. */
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
