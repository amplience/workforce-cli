import {Flags} from '@oclif/core'

import type {ExportedWebhookListener} from '../../../types/webhooks.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {toExportedWebhookListener} from '../webhooks.service.js'
import {renderWebhookListener} from './get.presenter.js'
import {fetchWebhookListener} from './get.service.js'

export default class WebhooksGet extends BaseCommandWithProfile<typeof WebhooksGet> {
  static description = 'Get a webhook by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --json > webhook.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the webhook to fetch'}),
  }

  async run(): Promise<ExportedWebhookListener> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Webhook ID'}),
      required: true,
    })

    const webhook = await this.withProgress('Fetching webhook...', () => fetchWebhookListener(this.profile.token, id))

    if (webhook === undefined) {
      this.error(`No webhook found with id "${id}"`)
    }

    this.log(renderWebhookListener(webhook))

    return toExportedWebhookListener(webhook)
  }
}
