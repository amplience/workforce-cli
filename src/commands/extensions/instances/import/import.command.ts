import {Flags} from '@oclif/core'
import {createWriteStream, mkdirSync, type WriteStream} from 'node:fs'
import path from 'node:path'

import type {
  ExportedExtensionInstance,
  Extension,
  InstanceImportResult,
  InstanceImportSummary,
} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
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

    const existingExtensionsByLabel = withDependencies
      ? await this.withProgress('Loading existing extensions...', () => fetchExtensionsByLabel(token, hubId))
      : new Map<string, Extension>()

    const context = createImportContext({
      dryRun,
      existingExtensionsByLabel,
      existingInstancesByLabel,
      hubId,
      token,
      withDependencies,
    })

    const logStream = this.openLogStream(source, total, dryRun)

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${instanceWord} from ${source}...`)
    this.log('')

    const results: InstanceImportResult[] = []
    const spinner = new Spinner('').start()

    for (let index = 0; index < total; index++) {
      const instance = instances[index]
      const percent = Math.round(((index + 1) / total) * 100)
      const progress = `[${percent}%]`.padStart(6)
      spinner.update(`${progress} Importing instance "${instance.label}"`)

      // eslint-disable-next-line no-await-in-loop
      const result = await importInstance(context, instance)
      results.push(result)

      this.emitActionLog(result, dryRun, spinner, logStream)
    }

    spinner.stop()
    logStream?.end()

    const summary = buildImportSummary(results, {dryRun, withDependencies})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private emitActionLog(
    result: InstanceImportResult,
    dryRun: boolean,
    spinner: Spinner,
    logStream?: WriteStream,
  ): void {
    const lines = formatResultLines(result, dryRun)

    if (logStream !== undefined) {
      const timestamp = new Date().toISOString()
      for (const [index, line] of lines.entries()) {
        const isInstanceLine = index === lines.length - 1
        const level = isInstanceLine && result.action === 'failed' ? '[ERROR]' : '[INFO] '
        logStream.write(`${timestamp} ${level} ${line}\n`)
      }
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

  private openLogStream(source: string, total: number, dryRun: boolean): undefined | WriteStream {
    const logFile = this.flags['log-file']
    if (logFile === undefined) {
      return undefined
    }

    mkdirSync(path.dirname(path.resolve(logFile)), {recursive: true})
    const stream = createWriteStream(logFile, {flags: 'a'})

    // Header marks the start of each run so successive appends are distinguishable.
    const header = `# ${new Date().toISOString()} — ${dryRun ? 'dry run: ' : ''}import ${total} instance(s) from ${source}`
    stream.write(`${header}\n`)

    return stream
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
