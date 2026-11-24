import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {listProfiles, profileExists, removeProfile} from '../../../lib/credentials.js'
import {select} from '../../../lib/prompts.js'

export default class ProfilesRemove extends BaseCommand<typeof ProfilesRemove> {
  static args = {}
  static description = 'Remove a profile.'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --name dev`,
    `<%= config.bin %> <%= command.id %> --name dev --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.', required: false}),
    name: Flags.string({description: 'Name of the profile to remove.', required: false}),
  }

  async run(): Promise<void> {
    const {value: name} = await this.resolveFlagValue('name', {
      prompt: () => this.promptForProfile(),
      required: true,
    })

    if (!(await profileExists(name))) {
      this.error(`Profile "${name}" does not exist`)
    }

    const confirmed = await this.confirm(`Remove profile "${name}"?`)

    if (!confirmed) {
      return this.abort()
    }

    await removeProfile(name)

    this.log(`Profile "${name}" removed`)
  }

  private async promptForProfile(): Promise<string> {
    const profiles = await listProfiles()

    if (profiles.length === 0) {
      return this.error('No profiles found. Add one with "workforce profiles add".')
    }

    return select({
      choices: profiles.map((profile) => ({value: profile})),
      message: 'Select a profile to remove',
    })
  }
}
