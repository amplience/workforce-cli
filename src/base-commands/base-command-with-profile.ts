import {Command, Flags, type Interfaces} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {ApiError} from '../lib/api-error.js'
import {getDefaultProfile, getProfile, type Profile} from '../lib/credentials.js'
import {confirm} from '../lib/prompts.js'
import {BaseCommand, ResolveFlagOptions} from './base-command.js'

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

  /**
   * Resolves a boolean flag value, optionally prompting the user for a value if the flag is not provided.
   */
  protected async resolveFlagBoolean(
    flagName: string,
    options?: ResolveFlagOptions<boolean, boolean, boolean>,
  ): Promise<boolean> {
    const flagValue = this.flags[flagName] as boolean | undefined

    if (flagValue !== undefined) {
      return flagValue
    }

    if (this.flags.force) {
      return options?.default ?? true
    }

    if (options?.required) {
      this.error(`The --${flagName} flag is required`)
    }

    if (options?.prompt) {
      const promptValue = await options.prompt()
      return promptValue ?? false
    }

    return options?.default ?? false
  }

  /**
   * These are to specify the overloads for the resolveFlagFile method. The
   * value type defaults to `string` but can be `number` for integer flags.
   * If options.required is true, the return value will be {source: string; value: V}.
   * If options.required is false or undefined, the return value will be {source: string; value: undefined | V}.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options: ResolveFlagOptions<V, undefined, true>,
  ): Promise<{source: string; value: V}>
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, undefined, boolean>,
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so.
   * If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, undefined, boolean>,
  ): Promise<{source: string; value: undefined | V}> {
    let value = this.flags[flagName] as undefined | V

    if (value === '-') {
      value = (this.stdinCache ?? (await this.readStdin())) as V
      if (value === undefined && this.flags.force) {
        return this.error(`The --${flagName} flag is required when using --force`)
      }

      return {source: 'stdin', value}
    }

    if (value === undefined) {
      if (this.flags.force) {
        return this.error(`The --${flagName} flag is required when using --force`)
      }

      if (options?.prompt) {
        value = await options.prompt()
      }
    }

    if (value === undefined) {
      if (options?.required) {
        return this.error(`The --${flagName} flag is required`)
      }

      return {source: 'the provided contents', value: undefined}
    }

    // File resolution only applies to string values (a path)
    if (typeof value === 'string' && (await this.resolvesToFile(value))) {
      try {
        const contents = await readFile(value, 'utf8')
        return {source: `"${value}"`, value: contents as V}
      } catch {
        return this.error(`Could not read file at "${value}"`)
      }
    }

    if (typeof value === 'string' && this.looksLikeFilePath(value)) {
      return this.error(`File not found: "${value}"`)
    }

    return {source: 'the provided contents', value}
  }

  /**
   * These are to specify the overloads for the resolveFlagValue method. The
   * value type defaults to `string` but can be `number` for integer flags.
   * If options.required is true, the return value will be {source: string; value: V}.
   * If options.required is false or undefined, the return value will be {source: string; value: undefined | V}.
   */
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options: ResolveFlagOptions<V, undefined, true>,
  ): Promise<{source: string; value: V}>
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, undefined, boolean>,
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so.
   * If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   */
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, undefined, boolean>,
  ): Promise<{source: string; value: undefined | V}> {
    let value = this.flags[flagName] as undefined | V

    if (value === undefined) {
      if (this.flags.force) {
        return this.error(`The --${flagName} flag is required when using --force`)
      }

      if (options?.prompt) {
        value = await options.prompt()
      }
    }

    if (value === undefined) {
      if (options?.required) {
        return this.error(`The --${flagName} flag is required`)
      }

      return {source: 'the provided contents', value: undefined}
    }

    return {source: 'the provided contents', value}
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
