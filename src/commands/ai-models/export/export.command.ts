import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {AIModelConfig} from '../../../types/ai-models.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchContentGenerationModels} from '../ai-models.service.js'

export default class AIModelsExport extends BaseCommandWithProfile<typeof AIModelsExport> {
  static description = 'Export all AI model configurations on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > models.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > models.json`,
  ]
  static flags = {
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<AIModelConfig[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const models = await this.withProgress('Exporting AI model configurations...', () =>
      fetchContentGenerationModels(token, hubId),
    )

    const configs: AIModelConfig[] = models.map((model) => ({
      enabled: model.enabled,
      id: model.id,
      label: model.label,
    }))

    this.log(formatExport(configs, format as ExportFormat))

    return configs
  }
}
