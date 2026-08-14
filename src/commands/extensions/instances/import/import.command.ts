import {Flags} from '@oclif/core'

import type {ImporterDefinition, ImportOutcome} from '../../../../lib/import/importer.js'
import type {
  InstanceCreateInput,
  InstanceImportItem,
  InstanceUpdateInput,
} from '../../../../lib/import/importers/extension-instance.js'
import type {ExtensionInstance} from '../../../../types/extensions.js'
import type {ImportActionCounts} from '../../../../types/import.js'

import {
  formatOutcomeLines,
  ImportBaseCommand,
  importFlags,
  renderDependencyImportSummary,
} from '../../../../base-commands/import-base-command.js'
import {collectReferences} from '../../../../lib/dependencies/extract-references.js'
import {FileLogger} from '../../../../lib/file-logger.js'
import {emitActionLog} from '../../../../lib/import/action-log.js'
import {countsLine} from '../../../../lib/import/counts.js'
import {orchestrate} from '../../../../lib/import/orchestrate.js'
import {rewriteItemReferences} from '../../../../lib/import/rewrite-references.js'
import {input} from '../../../../lib/prompts.js'
import {buildDependencyStages, buildImporter} from '../../../shared/import-transports.service.js'

type InstanceImporter = ImporterDefinition<
  InstanceImportItem,
  ExtensionInstance,
  InstanceCreateInput,
  InstanceUpdateInput
>

/** An instance carrying its release's createdDate, used to order the import. */
type OrderedInstance = InstanceImportItem & {extensionRelease: {createdDate?: string}}

export type InstancesImportSummary = {
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  instances: ImportActionCounts
  total: number
}

export default class ExtensionsInstancesImport extends ImportBaseCommand<typeof ExtensionsInstancesImport> {
  static description =
    'Import extension instances from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description:
        'Directory to read the instances\u2019 extension and release dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also create or update each instance\u2019s extension and release, from --dependencies-dir',
    }),
  }

  async run(): Promise<InstancesImportSummary> {
    const {hubId, token} = this.profile
    const dryRun = this.flags['dry-run'] ?? false
    const instanceDef = buildImporter('extension-instance', token, hubId)

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const instances = this.parseInstances(instanceDef, contents, source)
    // Import older releases first so a later "latest" release wins.
    instances.sort((a, b) =>
      ((a as OrderedInstance).extensionRelease.createdDate ?? '').localeCompare(
        (b as OrderedInstance).extensionRelease.createdDate ?? '',
      ),
    )

    if (!this.flags['with-dependencies']) {
      this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${instances.length} instance(s) from ${source}...`)
      this.log('')
      const summary = await this.importParsed(instanceDef, instances, {entityNoun: 'instance'})
      this.log('')
      this.log(`${dryRun ? 'Dry run — ' : ''}${countsLine(summary.counts)}`)
      return {dependencies: {}, dryRun, instances: summary.counts, total: summary.total}
    }

    return this.importInstancesWithDependencies({instanceDef, instances, source})
  }

  private async importInstancesWithDependencies(options: {
    instanceDef: InstanceImporter
    instances: InstanceImportItem[]
    source: string
  }): Promise<InstancesImportSummary> {
    const {instanceDef, instances, source} = options
    const {hubId, token} = this.profile
    const dryRun = this.flags['dry-run'] ?? false
    const dir = await this.resolveInstanceDependenciesDir()

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${instances.length} instance(s) and their dependencies. Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    this.logToStderr(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${instances.length} instance(s) and their dependencies from ${source}...`,
    )

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${instances.length} instance(s) and dependencies from ${source}`,
    )

    // Load only the extension and release dependency stages the instances
    // reference; the instances themselves come from --file, not the directory.
    const seeds = instances.flatMap((instance) => collectReferences(instance, instanceDef.sourceId(instance)))
    const depStages = (await buildDependencyStages(token, hubId, dir, seeds)).filter(
      (stage) => (stage.def as {kind: string}).kind !== 'extension-instance',
    )

    const {idMap, stages: stageResults} = await orchestrate(depStages, {
      dryRun,
      onResult: (kind, outcome, spinner) =>
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(outcome.label ?? '', kind, outcome, dryRun),
          log,
          spinner,
        }),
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

    // Remap each instance's extension and release references to their target-hub
    // ids, warning about any that could not be resolved from the dependency files.
    const rewritten = instances.map((instance) => {
      const {unmapped, value} = rewriteItemReferences(instance, idMap, instanceDef.sourceId(instance))
      for (const ref of unmapped) {
        const reason = unresolvedReason(outcomeBySourceId.get(ref.id))
        this.logToStderr(
          `Unresolved ${ref.kind} dependency "${ref.id}" in instance "${instanceDef.label(value)}" - ${reason}`,
        )
      }

      return value
    })

    const instanceSummary = await this.importParsed(instanceDef, rewritten, {
      confirm: false,
      entityNoun: 'instance',
      log,
    })

    await log?.close()

    const dependencies: Record<string, ImportActionCounts> = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const summary: InstancesImportSummary = {
      dependencies,
      dryRun,
      instances: instanceSummary.counts,
      total: instanceSummary.total,
    }

    this.log('')
    this.log(
      renderDependencyImportSummary('instance', {
        counts: instanceSummary.counts,
        dependencies,
        dryRun,
        total: instanceSummary.total,
      }),
    )

    return summary
  }

  private parseInstances(def: InstanceImporter, contents: string, source: string): InstanceImportItem[] {
    let instances: InstanceImportItem[]
    try {
      instances = def.parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (instances.length === 0) {
      return this.error(`No extension instances found in ${source}`)
    }

    return instances
  }

  private async resolveInstanceDependenciesDir(): Promise<string> {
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

/** Explain why an instance reference could not be mapped to a target-hub id. */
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
