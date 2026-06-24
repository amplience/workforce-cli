import {Command} from '@oclif/core'

import {getDefaultProfile, getProfile, type Profile} from '../lib/credentials.js'

export abstract class BaseCommandWithProfile extends Command {
  protected async getProfileContext(): Promise<Profile & {hubId: string}> {
    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.hubId === undefined) {
      this.error('No hub is assigned to the default profile. Assign one with "workforce profiles set-hub".')
    }

    return {...profile, hubId: profile.hubId}
  }
}
