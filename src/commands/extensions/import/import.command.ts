import type {GenericImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class ExtensionsImport extends ImportBaseCommand<typeof ExtensionsImport> {
  static description =
    'Import extensions from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./extensions.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./extensions.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./extensions.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./extensions.jsonl`,
  ]
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('extension', token, hubId)
    return this.runImport({def, entityNoun: 'extension'})
  }
}
