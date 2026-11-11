import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {secretFlags} from '../../../../base-commands/secret-flags.js'
import {addProfileWebhook} from '../../../../lib/credentials.js'
import {input, select} from '../../../../lib/prompts.js'
import {fetchWebhookListener} from '../../../webhooks/get/get.service.js'
import {fetchAllWebhookListeners} from '../../../webhooks/webhooks.service.js'

export default class ProfilesWebhooksAdd extends BaseCommandWithProfile<typeof ProfilesWebhooksAdd> {
  static args = {}
  static description = 'Add a webhook configuration to the default profile'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name orders --id webhook-123`,
    `<%= config.bin %> <%= command.id %> --name orders --id webhook-123 --secret-file ./secret.txt --limit-per-hour 50`,
  ]
  static flags = {
    id: Flags.string({description: 'Webhook ID'}),
    'limit-per-hour': Flags.integer({default: 100, description: 'Maximum webhook requests per hour'}),
    name: Flags.string({description: 'Name for the webhook configuration'}),
    ...secretFlags(),
  }

  async run(): Promise<void> {
    const {flags} = this
    const profileName = this.profile.name

    const {value: name} = await this.resolveFlagValue('name', {
      prompt: () => input({message: 'Name'}),
      required: true,
    })
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => this.promptForWebhookId(),
      required: true,
    })

    const existing = await this.withProgress('Fetching webhook...', () => fetchWebhookListener(this.profile.token, id))

    if (existing === undefined) {
      this.error(`No webhook found with id "${id}"`)
    }

    if (existing.cmsHub.id !== this.profile.hubId) {
      this.error(`Webhook "${id}" does not belong to the hub assigned to profile "${profileName}"`)
    }

    const secret = await this.resolveSecret(
      existing.security.type === 'hmac' ? {prompt: 'Webhook secret', required: true} : {},
    )

    const webhook = {
      id,
      limitPerHour: flags['limit-per-hour'],
      ...(secret === undefined ? {} : {secret}),
    }

    try {
      await addProfileWebhook(profileName, name, webhook)
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    this.log(`Webhook "${name}" added to profile "${profileName}"`)
  }

  private async promptForWebhookId(): Promise<string> {
    const webhooks = await this.withProgress('Fetching webhooks...', () =>
      fetchAllWebhookListeners(this.profile.token, this.profile.hubId),
    )

    if (webhooks.length === 0) {
      return this.error('No webhooks found on the hub assigned to the profile')
    }

    return select({
      choices: webhooks.map((webhook) => ({name: webhook.label, value: webhook.id})),
      message: 'Select a webhook',
    })
  }
}
