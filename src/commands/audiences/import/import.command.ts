import type {GenericImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class AudiencesImport extends ImportBaseCommand<typeof AudiencesImport> {
  static deprecationOptions = {
    message: '⚠️ Audiences commands are deprecated and will be removed in a future release.',
  }
  static description =
    'Import audiences from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./audiences.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./audiences.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./audiences.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./audiences.jsonl`,
  ]
  static flags = {...importFlags}
  static state = 'deprecated'

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('audience', token, hubId)
    return this.runImport({def, entityNoun: 'audience'})
  }
}
