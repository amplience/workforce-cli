import type {GenericImportSummary} from '../../../base-commands/import-base-command.js'

import {ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class WebhooksImport extends ImportBaseCommand<typeof WebhooksImport> {
  static description =
    'Import webhooks from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.json --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log --force`,
  ]
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('webhook', token, hubId)
    return this.runImport({def, entityNoun: 'webhook'})
  }
}
