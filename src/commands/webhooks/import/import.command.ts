import type {GenericImportSummary} from '../../../base-commands/import-base-command.js'

import {ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {buildWebhookImporter} from '../../shared/import-transports.service.js'

export default class WebhooksImport extends ImportBaseCommand<typeof WebhooksImport> {
  static description = 'Import webhooks from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.json`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    // Reject still-placeholder HMAC secrets (fail create, omit on update) — unlike
    // flow dependency import, which sends secret placeholders literally.
    const def = buildWebhookImporter(token, hubId, true)
    return this.runImport({def, entityNoun: 'webhook'})
  }
}
