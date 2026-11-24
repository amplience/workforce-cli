import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {getApiErrorMessage} from '../../../lib/api-error.js'
import {getProfile, listProfiles, setProfileHub} from '../../../lib/credentials.js'
import {select} from '../../../lib/prompts.js'
import {fetchHubs} from '../profiles.service.js'

export default class ProfilesSetHub extends BaseCommand<typeof ProfilesSetHub> {
  static args = {}
  static description = 'Assign an Amplience hub to a profile.'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --name dev`,
    `<%= config.bin %> <%= command.id %> --name dev --hub 5f9b2c1d4e6a7b8c9d0e1f23`,
  ]
  static flags = {
    hub: Flags.string({description: 'The id of the hub to assign to the profile.', required: false}),
    name: Flags.string({description: 'Name of the profile to assign the hub to.', required: false}),
  }

  async run(): Promise<void> {
    const {value: name} = await this.resolveFlagValue('name', {
      prompt: () => this.promptForProfile(),
      required: true,
    })

    const profile = await getProfile(name)

    if (profile === undefined) {
      this.error(`Profile "${name}" does not exist`)
    }

    const {value: hubId} = await this.resolveFlagValue('hub', {
      prompt: () => this.promptForHub(profile.token),
      required: true,
    })

    await setProfileHub(name, hubId)

    this.log(`Hub "${hubId}" assigned to profile "${name}"`)
  }

  private async promptForHub(token: string): Promise<string> {
    let hubs
    try {
      hubs = await fetchHubs(token)
    } catch (error) {
      const message = getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))
      return this.error(message)
    }

    if (hubs.length === 0) {
      return this.error('No hubs are available for this profile.')
    }

    return select({
      choices: hubs.map((hub) => ({name: hub.name, value: hub.id})),
      message: 'Select a hub',
    })
  }

  private async promptForProfile(): Promise<string> {
    const profiles = await listProfiles()

    if (profiles.length === 0) {
      return this.error('No profiles found. Add one with "workforce profiles add".')
    }

    return select({
      choices: profiles.map((profile) => ({value: profile})),
      message: 'Select a profile',
    })
  }
}
