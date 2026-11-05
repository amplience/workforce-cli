import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {AIModel} from '../../../types/ai-models.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchContentGenerationModels} from '../ai-models.service.js'

export default class AIModelsExport extends BaseCommandWithProfile<typeof AIModelsExport> {
  static description = 'Export all AI model configurations on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --format json`,
    `<%= config.bin %> <%= command.id %> > models.jsonl`,
    `<%= config.bin %> <%= command.id %> --format json > models.json`,
  ]
  static flags = {
    format: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<AIModel[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})

    const models = await this.withProgress('Exporting AI model configurations...', () =>
      fetchContentGenerationModels(token, hubId),
    )

    this.log(formatExport(models, format as ExportFormat))

    return models
  }
}
