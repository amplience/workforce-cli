import {confirm, input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {createContentFlow, updateContentFlow} from '../flows.service.js'
import {renderImportSummary} from './import.presenter.js'
import {ImportFlow, ImportResult, ImportSummary, parseFlowsFile, resolvesToFile} from './import.service.js'

export default class FlowsImport extends BaseCommandWithProfile<typeof FlowsImport> {
  static description = 'Import content flows from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.json`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace --force`,
  ]
  static flags = {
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
    replace: Flags.boolean({
      allowNo: true,
      char: 'r',
      description: 'Replace flows that already exist on the hub',
      required: false,
    }),
  }

  async run(): Promise<ImportSummary> {
    const {hubId, token} = this.profile

    let {file} = this.flags

    if (!file && this.flags.force) {
      return this.error('The --file flag is required when using --force')
    }

    file = this.flags.file ?? (await input({message: 'Path to a .json or .jsonl file to import, or the file contents'}))

    let contents: string
    let source: string
    if (await resolvesToFile(file)) {
      try {
        contents = await readFile(file, 'utf8')
      } catch {
        return this.error(`Could not read file at "${file}"`)
      }

      source = `"${file}"`
    } else {
      contents = file
      source = 'the provided contents'
    }

    let flows
    try {
      flows = parseFlowsFile(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (flows.length === 0) {
      return this.error(`No flows found in ${source}`)
    }

    const replace =
      this.flags.replace ?? (this.flags.force ? false : await confirm({message: 'Replace flows that already exist?'}))

    const total = flows.length

    if (!this.flags.force) {
      const toCreate = flows.filter((flow) => !flow.id).length
      const toUpdate = replace ? total - toCreate : 0

      const confirmed = await confirm({
        message: `You are about to create ${toCreate} and update ${toUpdate} flows. Are you sure?`,
      })

      if (!confirmed) {
        this.log('Aborted')
        return {created: 0, failed: 0, results: [], skipped: 0, total: 0, updated: 0}
      }
    }

    const results: ImportResult[] = []

    this.log(`Importing ${total} ${total === 1 ? 'flow' : 'flows'} from ${source}...`)
    this.log('')

    for (let index = 0; index < total; index++) {
      const percent = Math.round(((index + 1) / total) * 100)
      const progress = `[${percent}%]`.padStart(6)
      // eslint-disable-next-line no-await-in-loop
      results.push(await this.importFlow({flow: flows[index], hubId, progress, replace, token}))
    }

    const summary: ImportSummary = {
      created: results.filter((result) => result.action === 'created').length,
      failed: results.filter((result) => result.action === 'failed').length,
      results,
      skipped: results.filter((result) => result.action === 'skipped').length,
      total,
      updated: results.filter((result) => result.action === 'updated').length,
    }

    this.clearProgressLine()
    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  /**
   * Erase the current live progress line, if one is active, so the next
   * permanent line is rendered cleanly.
   */
  private clearProgressLine(): void {
    if (this.showsLiveProgress()) {
      process.stdout.write('\r\u001B[K')
    }
  }

  /**
   * Import a single flow, creating it, updating it or skipping it based on
   * whether it already exists and whether `replace` is set. Logs progress and
   * returns the result for the summary tally.
   */
  private async importFlow(options: {
    flow: ImportFlow
    hubId: string
    progress: string
    replace: boolean
    token: string
  }): Promise<ImportResult> {
    const {flow, hubId, progress, replace, token} = options

    if (flow.id && !replace) {
      this.clearProgressLine()
      this.log(`${progress} Skipping existing flow "${flow.id}" (use --replace to overwrite)`)
      return {action: 'skipped', flow}
    }

    try {
      if (flow.id) {
        this.logProgress(`${progress} Updating flow "${flow.id}"`)
        await updateContentFlow(token, {
          description: flow.description,
          flow: flow.flow,
          id: flow.id,
          label: flow.label,
        })
        return {action: 'updated', flow}
      }

      this.logProgress(`${progress} Creating flow "${flow.label}"`)
      await createContentFlow(token, {
        cmsHubId: hubId,
        description: flow.description,
        flow: flow.flow,
        label: flow.label,
      })
      return {action: 'created', flow}
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.clearProgressLine()
      this.log(`${progress} Failed to import flow "${flow.id ?? flow.label}": ${message}`)
      return {action: 'failed', error: message, flow}
    }
  }

  /**
   * Log a transient progress message. On an interactive terminal this
   * overwrites the previous progress line so only a single, updating line is
   * shown. Otherwise it falls back to a regular log line.
   */
  private logProgress(message: string): void {
    if (this.showsLiveProgress()) {
      process.stdout.write(`\r\u001B[K${message}`)
    } else {
      this.log(message)
    }
  }

  private showsLiveProgress(): boolean {
    return Boolean(process.stdout.isTTY) && !this.jsonEnabled()
  }
}
