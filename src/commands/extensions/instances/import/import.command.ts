import {Flags} from '@oclif/core'

import type {InstanceImportItem} from '../../../../lib/import/importers/extension-instance.js'
import type {DependencyImportSummary} from '../../../shared/import-summary.presenter.js'

import {ImportBaseCommand, importFlags} from '../../../../base-commands/import-base-command.js'
import {rewriteReferences} from '../../../../lib/flow-import/rewrite-references.js'
import {orchestrate} from '../../../../lib/import/orchestrate.js'
import {input} from '../../../../lib/prompts.js'
import {renderDependencyImportSummary} from '../../../shared/import-summary.presenter.js'
import {
  buildDependencyStages,
  buildImporter,
  globalExtensionIdsFromInstances,
} from '../../../shared/import-transports.service.js'

export default class ExtensionsInstancesImport extends ImportBaseCommand<typeof ExtensionsInstancesImport> {
  static description =
    'Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the extensions and releases each instance references.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./instances.jsonl --with-dependencies --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description: 'Directory to read instance dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also import the extensions and releases each instance references, from --dependencies-dir',
    }),
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('extension-instance', token, hubId, new Set())

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'instance'})
      return {
        dependencies: {},
        dryRun: summary.dryRun,
        parent: summary.counts,
        parentKind: 'extension-instances',
        total: summary.total,
      }
    }

    const dir = await this.resolveDependenciesDir()
    const dryRun = this.flags['dry-run'] ?? false

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const instances = this.parseInstancesContent(def.parse, contents, source)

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

    // The externally-managed extension ids are recorded on the instances' nested
    // extension, so they are derived from the file being imported.
    const globalExtensionIds = globalExtensionIdsFromInstances(instances)
    const stages = await buildDependencyStages(token, hubId, dir, globalExtensionIds)
    const {idMap, stages: stageResults} = await orchestrate(stages, {dryRun})

    for (const stage of stageResults) {
      for (const outcome of stage.outcomes) {
        const label = outcome.label ?? outcome.sourceId ?? ''
        if (outcome.action === 'skipped' && outcome.reason !== undefined) {
          this.logToStderr(`Skipped ${stage.kind} "${label}" - ${outcome.reason}`)
        } else if (outcome.action === 'failed' && outcome.error !== undefined) {
          this.logToStderr(`Failed to import ${stage.kind} "${label}" - ${outcome.error}`)
        }
      }

      for (const ref of stage.unresolved) {
        this.logToStderr(`Unresolved ${ref.kind} dependency "${ref.id}" in ${stage.kind} "${ref.from}" - ${ref.reason}`)
      }
    }

    const rewritten = instances.map((instance) => rewriteReferences(instance, idMap))
    const instanceSummary = await this.importParsed(def, rewritten, {confirm: false, entityNoun: 'instance'})

    const dependencies: DependencyImportSummary['dependencies'] = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const summary: DependencyImportSummary = {
      dependencies,
      dryRun,
      parent: instanceSummary.counts,
      parentKind: 'extension-instances',
      total: instanceSummary.total,
    }

    this.log('')
    this.log(renderDependencyImportSummary(summary))

    return summary
  }

  private parseInstancesContent(
    parse: (contents: string) => InstanceImportItem[],
    contents: string,
    source: string,
  ): InstanceImportItem[] {
    let instances
    try {
      instances = parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (instances.length === 0) {
      return this.error(`No extension instances found in ${source}`)
    }

    return instances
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
