import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {listProfiles, profileExists, removeProfile} from '../../../lib/credentials.js'
import {select} from '../../../lib/prompts.js'

export default class ProfilesRemove extends BaseCommand {
  static args = {}
  static description = 'Remove a profile'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --name dev`,
    `<%= config.bin %> <%= command.id %> --name dev --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt', required: false}),
    name: Flags.string({description: 'Name of the profile to remove', required: false}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(ProfilesRemove)

    let {name} = flags

    if (name === undefined) {
      this.requireInteractive('The --name flag is required')
      const profiles = await listProfiles()

      if (profiles.length === 0) {
        this.error('No profiles found. Add one with "workforce profiles add".')
      }

      name = await select({
        choices: profiles.map((profile) => ({value: profile})),
        message: 'Select a profile to remove',
      })
    }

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
}
