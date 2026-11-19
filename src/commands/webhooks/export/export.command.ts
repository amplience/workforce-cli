import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {ExportedWebhookListener} from '../../../types/webhooks.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchAllWebhookListenersForExport} from '../webhooks.service.js'

export default class WebhooksExport extends BaseCommandWithProfile<typeof WebhooksExport> {
  static description = 'Export all webhooks on the hub assigned to the default profile. The HMAC secret of each webhook is replaced with a placeholder. See docs/paradigms/secrets.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> > webhooks.jsonl`,
    `<%= config.bin %> <%= command.id %> --format json > webhooks.json`,
  ]
  static flags = {
    format: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<ExportedWebhookListener[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})

    const webhooks = await this.withProgress('Exporting webhooks...', () =>
      fetchAllWebhookListenersForExport(token, hubId),
    )

    this.log(formatExport(webhooks, format as ExportFormat))

    return webhooks
  }
}
