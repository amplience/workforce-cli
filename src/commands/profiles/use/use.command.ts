import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {listProfiles, profileExists, setDefaultProfile} from '../../../lib/credentials.js'
import {select} from '../../../lib/prompts.js'

export default class ProfilesUse extends BaseCommand<typeof ProfilesUse> {
  static args = {}
  static description = 'Set the default profile used when commands are run.'
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --name dev`]
  static flags = {
    name: Flags.string({description: 'Name of the profile to use as the default.', required: false}),
  }

  async run(): Promise<void> {
    const {value: name} = await this.resolveFlagValue('name', {
      prompt: () => this.promptForProfile(),
      required: true,
    })

    if (!(await profileExists(name))) {
      this.error(`Profile "${name}" does not exist`)
    }

    await setDefaultProfile(name)

    this.log(`Profile "${name}" is now the default`)
  }

  private async promptForProfile(): Promise<string> {
    const profiles = await listProfiles()

    if (profiles.length === 0) {
      return this.error('No profiles found. Add one with "workforce profiles add".')
    }

    return select({
      choices: profiles.map((profile) => ({value: profile})),
      message: 'Select the default profile',
    })
  }
}
