import type {GenericImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class TonesImport extends ImportBaseCommand<typeof TonesImport> {
  static deprecationOptions = {
    message: '⚠️ Tones commands are deprecated and will be removed in a future release.',
  }
  static description =
    'Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./tones.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./tones.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./tones.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./tones.jsonl`,
  ]
  static flags = {...importFlags}
  static state = 'deprecated'

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('tone', token, hubId)
    return this.runImport({def, entityNoun: 'tone'})
  }
}
