import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {listProfiles, profileExists, setDefaultProfile} from '../../../lib/credentials.js'
import {select} from '../../../lib/prompts.js'

export default class ProfilesUse extends BaseCommand {
  static args = {}
  static description = 'Set the default profile used when commands are run'
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --name dev`]
  static flags = {
    name: Flags.string({description: 'Name of the profile to use as the default', required: false}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(ProfilesUse)

    let {name} = flags

    if (name === undefined) {
      this.requireInteractive('The --name flag is required')
      const profiles = await listProfiles()

      if (profiles.length === 0) {
        this.error('No profiles found. Add one with "workforce profiles add".')
      }

      name = await select({
        choices: profiles.map((profile) => ({value: profile})),
        message: 'Select the default profile',
      })
    }

    if (!(await profileExists(name))) {
      this.error(`Profile "${name}" does not exist`)
    }

    await setDefaultProfile(name)

    this.log(`Profile "${name}" is now the default`)
  }
}
