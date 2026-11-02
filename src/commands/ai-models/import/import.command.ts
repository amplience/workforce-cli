import type {GenericImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class AIModelsImport extends ImportBaseCommand<typeof AIModelsImport> {
  static description =
    'Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is applied; models are never created or removed. See docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./models.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./models.jsonl`,
  ]
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('ai-model', token, hubId)
    return this.runImport({def, entityNoun: 'AI model configuration'})
  }
}
