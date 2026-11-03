import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../../base-commands/base-command.js'
import {getDefaultProfile, getProfile, removeProfileWebhook} from '../../../../lib/credentials.js'
import {confirm} from '../../../../lib/prompts.js'

export default class ProfilesWebhooksRemove extends BaseCommand {
  static args = {}
  static description = 'Remove a webhook configuration from the default profile'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name orders`,
    `<%= config.bin %> <%= command.id %> --name orders --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt', required: false}),
    name: Flags.string({description: 'Name of the webhook configuration to remove', required: true}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(ProfilesWebhooksRemove)
    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)
    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.webhooks === undefined || !Object.hasOwn(profile.webhooks, flags.name)) {
      this.error(`Webhook "${flags.name}" does not exist on profile "${profileName}"`)
    }

    if (!flags.force) {
      const confirmed = await confirm({
        default: false,
        message: `Remove webhook "${flags.name}" from profile "${profileName}"?`,
      })

      if (!confirmed) {
        return this.abort()
      }
    }

    await removeProfileWebhook(profileName, flags.name)

    this.log(`Webhook "${flags.name}" removed from profile "${profileName}"`)
  }
}
