import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchWebhookListener} from '../get/get.service.js'
import {deleteWebhookListener} from '../webhooks.service.js'

export default class WebhooksDelete extends BaseCommandWithProfile<typeof WebhooksDelete> {
  static description = 'Delete a webhook on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the webhook to delete.'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Webhook ID'}),
      required: true,
    })

    const ownerHubId = await this.withProgress('Checking webhook...', async () => {
      const entity = await fetchWebhookListener(this.profile.token, id)
      return entity?.cmsHub.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Webhook "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete webhook "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting webhook...', () => deleteWebhookListener(this.profile.token, id))

    this.log(deleted ? `Deleted webhook "${id}"` : `Webhook "${id}" was not deleted`)

    return {deleted, id}
  }
}
