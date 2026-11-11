import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {addProfileWebhook} from '../../../../lib/credentials.js'
import {input, password, select} from '../../../../lib/prompts.js'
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
    secret: Flags.string({
      description: 'Webhook signing secret but cannot be provided directly; use --secret-file instead',
      exclusive: ['secret-file'],
      required: false,
    }),
    'secret-file': Flags.string({
      description: 'Path to a file containing the webhook signing secret, or "-" to read it from stdin',
      exclusive: ['secret'],
      required: false,
    }),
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

    const secret = await this.resolveSecret(existing.security.type === 'hmac')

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

  private async resolveSecret(isHmac: boolean): Promise<string | undefined> {
    const {value: secretFromFile} = await this.resolveFlagFile('secret-file')

    if (secretFromFile !== undefined) {
      return stripTrailingNewline(secretFromFile)
    }

    if (this.flags.secret !== undefined) {
      this.error(
        'Passing --secret directly exposes it in shell history and process listings. Use --secret-file instead (accepts a file path or "-" for stdin).',
      )
    }

    if (!isHmac) {
      return undefined
    }

    // Resolved as a plain value rather than a file: a typed secret must never be read as a file path.
    const {value} = await this.resolveFlagValue('secret-file', {
      prompt: () => password({mask: true, message: 'Webhook secret'}),
      required: true,
    })

    return value
  }
}

// Files normally end with a newline that is not part of the secret and would break signature verification.
// Deliberately not `.trim()`: unlike a token, a signing secret is arbitrary user-chosen text, so leading or
// trailing spaces may be part of it and trimming them would silently break signature verification.
function stripTrailingNewline(value: string): string {
  return value.replace(/\r?\n$/, '')
}
