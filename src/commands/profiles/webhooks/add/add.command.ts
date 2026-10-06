import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../../base-commands/base-command.js'
import {addProfileWebhook, getDefaultProfile} from '../../../../lib/credentials.js'

export default class ProfilesWebhooksAdd extends BaseCommand {
  static args = {}
  static description = 'Add a webhook configuration to the default profile'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name orders --id webhook-123`,
    `<%= config.bin %> <%= command.id %> --name orders --id webhook-123 --secret secret --max-concurrency 5 --limit-per-hour 50`,
  ]
  static flags = {
    id: Flags.string({description: 'Webhook ID', required: true}),
    'limit-per-hour': Flags.integer({default: 100, description: 'Maximum webhook requests per hour'}),
    'max-concurrency': Flags.integer({default: 10, description: 'Maximum concurrent webhook requests'}),
    name: Flags.string({description: 'Name for the webhook configuration', required: true}),
    secret: Flags.string({description: 'Webhook signing secret', required: false}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(ProfilesWebhooksAdd)
    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const webhook = {
      id: flags.id,
      limitPerHour: flags['limit-per-hour'],
      maxConcurrency: flags['max-concurrency'],
      ...(flags.secret === undefined ? {} : {secret: flags.secret}),
    }

    try {
      await addProfileWebhook(profileName, flags.name, webhook)
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error))
    }

    this.log(`Webhook "${flags.name}" added to profile "${profileName}"`)
  }
}
