import {confirm, input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {createContentFlow, updateContentFlow} from '../flows.service.js'
import {renderImportSummary} from './import.presenter.js'
import {ImportResult, ImportSummary, parseFlowsFile, resolvesToFile} from './import.service.js'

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

    const file =
      this.flags.file ?? (await input({message: 'Path to a .json or .jsonl file to import, or the file contents'}))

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

    const replace = this.flags.replace ?? (await confirm({message: 'Replace flows that already exist?'}))

    const total = flows.length

    if (!this.flags.force) {
      const toCreate = flows.filter((flow) => !flow.id).length
      const toUpdate = replace ? total - toCreate : 0

      const confirmed = await confirm({
        message: `You are about to create ${toCreate} and update ${toUpdate} flows. Are you sure you want to continue?`,
      })

      if (!confirmed) {
        this.log('Aborted')
        return {created: 0, failed: 0, results: [], skipped: 0, total: 0, updated: 0}
      }
    }

    const results: ImportResult[] = []
    let created = 0
    let updated = 0
    let skipped = 0
    let failed = 0

    this.log(`Importing ${total} ${total === 1 ? 'flow' : 'flows'} from ${source}...`)
    this.log('')

    for (let index = 0; index < total; index++) {
      const flow = flows[index]
      const percent = Math.round(((index + 1) / total) * 100)
      const progress = `[${percent}%]`.padStart(6)

      if (flow.id && !replace) {
        this.log(`${progress} Skipping existing flow "${flow.id}" (use --replace to overwrite)`)
        skipped++
        results.push({action: 'skipped', flow})
        continue
      }

      try {
        if (flow.id) {
          this.log(`${progress} Updating flow "${flow.id}"`)
          // eslint-disable-next-line no-await-in-loop
          await updateContentFlow(token, {
            description: flow.description,
            flow: flow.flow,
            id: flow.id as string,
            label: flow.label,
          })
          updated++
          results.push({action: 'updated', flow})
        } else {
          this.log(`${progress} Creating flow "${flow.label}"`)
          // eslint-disable-next-line no-await-in-loop
          await createContentFlow(token, {
            cmsHubId: hubId,
            description: flow.description,
            flow: flow.flow,
            label: flow.label,
          })
          created++
          results.push({action: 'created', flow})
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.log(`${progress} Failed to import flow "${flow.id ?? flow.label}": ${message}`)
        failed++
        results.push({action: 'failed', error: message, flow})
      }
    }

    const summary: ImportSummary = {created, failed, results, skipped, total, updated}

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }
}
