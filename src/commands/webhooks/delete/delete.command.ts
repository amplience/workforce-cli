import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {deleteWebhookListener} from '../webhooks.service.js'

export default class WebhooksDelete extends BaseCommandWithProfile<typeof WebhooksDelete> {
  static description = 'Delete a webhook on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the webhook to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete webhook "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting webhook...', () => deleteWebhookListener(this.profile.token, id))

    this.log(deleted ? `Deleted webhook "${id}"` : `Webhook "${id}" was not deleted`)

    return {deleted, id}
  }
}
