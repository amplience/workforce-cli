import {Flags} from '@oclif/core'

import type {
  ExportedExtensionInstance,
  InstanceImportResult,
  InstanceImportSummary,
} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {ImportLog} from '../../../../lib/import/import-log.js'
import {forEachWithProgress} from '../../../../lib/import/progress-loop.js'
import {Spinner} from '../../../../lib/progress.js'
import {input} from '../../../../lib/prompts.js'
import {fetchHubName} from '../../../profiles/profiles.service.js'
import {fetchExtensionInstances} from '../instances.service.js'
import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {createImportContext, fetchExtensionsByLabel, importInstance, parseInstances} from './import.service.js'

export default class ExtensionsInstancesImport extends BaseCommandWithProfile<typeof ExtensionsInstancesImport> {
  static description =
    'Import extension instances from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies --force`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    'dry-run': Flags.boolean({
      description: 'Preview the changes without applying them',
      required: false,
    }),
    file: Flags.string({
      description: 'Path to a .json or .jsonl file, or the raw file contents, to import',
      required: false,
    }),
    force: Flags.boolean({
      description: 'Skip the confirmation prompt',
      required: false,
    }),
    'log-file': Flags.string({
      description: 'Append the action log to this file, in addition to writing it to stderr',
      required: false,
    }),
    'with-dependencies': Flags.boolean({
      description: "Create or update each instance's extension and release if they do not already exist",
      required: false,
    }),
  }

  async run(): Promise<InstanceImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const instances = this.parseInstancesContent(contents, source)
    // maintain order of creation for releases, so that older releases are created first
    instances.sort((a, b) => a.extensionRelease.createdDate.localeCompare(b.extensionRelease.createdDate))
    const total = instances.length
    const instanceWord = total === 1 ? 'instance' : 'instances'

    const dryRun = this.flags['dry-run']
    const withDependencies = this.flags['with-dependencies']

    if (!dryRun) {
      const hubDisplay = this.flags.force ? hubId : await fetchHubName(token, hubId)
      const confirmed = await this.confirm(
        `You are about to import ${total} ${instanceWord} into hub "${hubDisplay}" (${hubId}). Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const existing = await this.withProgress('Loading existing extension instances...', () =>
      fetchExtensionInstances(token, hubId),
    )
    const existingInstancesByLabel = new Map(existing.map((instance) => [instance.label, instance]))

    const existingExtensionsByLabel = await this.withProgress('Loading existing extensions...', () =>
      fetchExtensionsByLabel(token, hubId),
    )

    const context = createImportContext({
      dryRun,
      existingExtensionsByLabel,
      existingInstancesByLabel,
      hubId,
      token,
      withDependencies,
    })

    const log = ImportLog.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} instance(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${instanceWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ExportedExtensionInstance, InstanceImportResult>(instances, {
      label: (instance) => `Importing instance "${instance.label}"`,
      onResult: (result, _item, _index, spinner) => this.emitActionLog(result, dryRun, spinner, log),
      process(instance) {
        return importInstance(context, instance)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun, withDependencies})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private emitActionLog(
    result: InstanceImportResult,
    dryRun: boolean,
    spinner: Spinner,
    log: ImportLog | undefined,
  ): void {
    const lines = formatResultLines(result, dryRun)

    if (log !== undefined) {
      const infoLines = result.action === 'failed' ? lines.slice(0, -1) : lines
      const errorLines = result.action === 'failed' ? lines.slice(-1) : []
      if (infoLines.length > 0) log.write(infoLines)
      if (errorLines.length > 0) log.write(errorLines, 'error')
    }

    if (process.stderr.isTTY) {
      // Suppress detail on interactive terminals to avoid flooding; surface only failures.
      if (result.action === 'failed') {
        spinner.persist(lines.at(-1) as string)
      }

      return
    }

    for (const line of lines) {
      process.stderr.write(`${line}\n`)
    }
  }

  private parseInstancesContent(contents: string, source: string): ExportedExtensionInstance[] {
    let instances
    try {
      instances = parseInstances(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (instances.length === 0) {
      return this.error(`No extension instances found in ${source}`)
    }

    return instances
  }
}
