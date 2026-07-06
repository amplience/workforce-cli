import {Command, Flags, type Interfaces} from '@oclif/core'

import {getDefaultProfile, getProfile, type Profile} from '../lib/credentials.js'

export type ProfileCommandFlags<T extends typeof Command> = Interfaces.InferredFlags<
  (typeof BaseCommandWithProfile)['baseFlags'] & T['flags']
>
export type ProfileCommandArgs<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

export abstract class BaseCommandWithProfile<T extends typeof Command> extends Command {
  static baseFlags = {
    profile: Flags.string({
      description: 'Profile to use instead of the default profile',
      required: false,
    }),
  }
  protected args!: ProfileCommandArgs<T>
  protected flags!: ProfileCommandFlags<T>
  protected profile!: Profile & {hubId: string}

  public async init(): Promise<void> {
    await super.init()
    const {args, flags} = await this.parse({
      args: this.ctor.args,
      baseFlags: (super.ctor as typeof BaseCommandWithProfile).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      flags: this.ctor.flags,
      strict: this.ctor.strict,
    })
    this.args = args as ProfileCommandArgs<T>
    this.flags = flags as ProfileCommandFlags<T>
    this.profile = await this.resolveProfileContext()
  }

  private async resolveProfileContext(): Promise<Profile & {hubId: string}> {
    const profileOverride = this.flags.profile

    const profileName = profileOverride ?? (await getDefaultProfile())

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.hubId === undefined) {
      this.error(
        profileOverride === undefined
          ? 'No hub is assigned to the default profile. Assign one with "workforce profiles set-hub".'
          : `No hub is assigned to profile "${profileName}". Assign one with "workforce profiles set-hub".`,
      )
    }

    return {...profile, hubId: profile.hubId}
  }
}
