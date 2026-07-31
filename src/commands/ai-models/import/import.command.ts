import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {input} from '../../../lib/prompts.js'
import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {
  createImportContext,
  fetchExistingModelsById,
  ImportAIModelConfig,
  importAIModelConfig,
  ImportResult,
  ImportSummary,
  parseAIModelConfigs,
} from './import.service.js'

export default class AIModelsImport extends BaseCommandWithProfile<typeof AIModelsImport> {
  static description =
    'Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is applied; models are never created or removed.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./models.json`,
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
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

  async run(): Promise<ImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const configs = this.parseConfigsContent(contents, source)
    const total = configs.length
    const modelWord = total === 1 ? 'model' : 'models'

    const dryRun = this.flags['dry-run']

    // AI models are global and matched by id. Load the hub's models up front so
    // each imported configuration can be resolved to a model to enable or
    // disable, and configurations whose id is unknown can be reported as
    // failures.
    const existingById = await this.withProgress('Loading AI models...', () => fetchExistingModelsById(token, hubId))

    const toEnable = configs.filter((config) => {
      const existing = existingById.get(config.id)
      return existing !== undefined && config.enabled && !existing.enabled
    }).length
    const toDisable = configs.filter((config) => {
      const existing = existingById.get(config.id)
      return existing !== undefined && !config.enabled && existing.enabled
    }).length

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to enable ${toEnable} and disable ${toDisable} models. Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const context = createImportContext({dryRun, existingById, hubId, token})

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} AI model configuration(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${modelWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportAIModelConfig, ImportResult>(configs, {
      label: (config) => `Importing model "${config.id}"`,
      onResult: (result, _item, _index, spinner) =>
        emitActionLog({
          failed: result.action === 'failed',
          lines: formatResultLines(result, dryRun),
          log,
          spinner,
        }),
      process(config) {
        return importAIModelConfig(context, config)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private parseConfigsContent(contents: string, source: string): ImportAIModelConfig[] {
    let configs
    try {
      configs = parseAIModelConfigs(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (configs.length === 0) {
      return this.error(`No AI model configurations found in ${source}`)
    }

    return configs
  }
}
