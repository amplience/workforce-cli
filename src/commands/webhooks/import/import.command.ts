import type {GenericImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class WebhooksImport extends ImportBaseCommand<typeof WebhooksImport> {
  static description =
    'Import webhooks from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./webhooks.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./webhooks.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./webhooks.jsonl --secrets-file ./secrets.json`,
    `<%= config.bin %> <%= command.id %> --file ./webhooks.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./webhooks.jsonl`,
  ]
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('webhook', token, hubId)
    return this.runImport({def, entityNoun: 'webhook'})
  }
}
