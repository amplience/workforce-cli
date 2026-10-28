import {Command, Flags, type Interfaces} from '@oclif/core'

import {ApiError} from '../lib/api-error.js'
import {getDefaultProfile, getProfile, type Profile} from '../lib/credentials.js'
import {confirm} from '../lib/prompts.js'
import {BaseCommand} from './base-command.js'

function isInvalidHubIdError(error: unknown, hubId: string | undefined): boolean {
  return (
    error instanceof ApiError &&
    error.type === 'graphql-invalid-id' &&
    hubId !== undefined &&
    error.message.includes(`"${hubId}"`)
  )
}

export type ProfileCommandFlags<T extends typeof Command> = Interfaces.InferredFlags<
  (typeof BaseCommandWithProfile)['baseFlags'] & T['flags']
>
export type ProfileCommandArgs<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

export abstract class BaseCommandWithProfile<T extends typeof Command> extends BaseCommand<T> {
  static baseFlags = {
    ...BaseCommand.baseFlags,
    profile: Flags.string({
      char: 'p',
      description: 'Profile to use instead of the default profile',
      required: false,
    }),
  }
  declare protected args: ProfileCommandArgs<T>
  declare protected flags: ProfileCommandFlags<T>
  protected profile!: Profile & {hubId: string; name: string}

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    if (isInvalidHubIdError(err, this.profile?.hubId)) {
      this.error('Invalid hub ID in profile. Update it with "workforce profiles set-hub".')
    }

    return super.catch(err)
  }

  protected async confirm(message = 'Are you sure?'): Promise<boolean> {
    if (this.flags.force) {
      return true
    }

    // Default to "no" so an accidental Enter never confirms a destructive action.
    return confirm({default: false, message})
  }

  public async init(): Promise<void> {
    // BaseCommand.init() already parses flags/args (using this class's own
    // baseFlags, resolved dynamically via the actual subclass's prototype
    // chain) and pre-reads stdin, so only the profile needs resolving here.
    await super.init()
    this.profile = await this.resolveProfileContext()
  }

  private async resolveProfileContext(): Promise<Profile & {hubId: string; name: string}> {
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

    return {...profile, hubId: profile.hubId, name: profileName}
  }
}
