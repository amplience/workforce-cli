import {confirm} from '@inquirer/prompts'
import {Command, Flags, type Interfaces} from '@oclif/core'
import {readFile, stat} from 'node:fs/promises'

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

  protected async confirm(message = 'Are you sure?', defaultValue = true): Promise<boolean> {
    if (this.flags.force) {
      return defaultValue
    }

    return confirm({default: defaultValue, message})
  }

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

  /**
   * Resolves a boolean flag value, optionally prompting the user for a value if the flag is not provided.
   * If the `--force` flag is used, it will return the default value or true if no default is provided.
   * @param flagName The name of the flag to resolve.
   * @param options Options for resolving the flag value.
   * @returns The resolved boolean value.
   * @throws An error if the flag is required but not provided.
   */
  protected async resolveFlagBoolean(
    flagName: string,
    options?: {
      default?: boolean
      prompt?: () => Promise<boolean>
      required?: boolean
    },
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
      return promptValue
    }

    return options?.default ?? false
  }

  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so. If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   * @param flagName The name of the flag to resolve.
   * @param options Options for resolving the flag value.
   * @returns An object containing the source of the value and the resolved value, or undefined if not provided and not required.
   * @throws An error if the flag is required but not provided, or if the file cannot be read.
   */
  protected async resolveFlagValue(
    flagName: string,
    options?: {
      checkFile?: boolean
      prompt?: () => Promise<string | undefined>
      required?: boolean
    },
  ): Promise<{
    source: string
    value: string | undefined
  }> {
    let value = this.flags[flagName] as string | undefined

    if (value === undefined) {
      if (this.flags.force) {
        return this.error(`The --${flagName} flag is required when using --force`)
      }

      if (options?.required) {
        return this.error(`The --${flagName} flag is required`)
      }

      if (options?.prompt) {
        value = await options.prompt()
      }
    }

    if (value === undefined) {
      return {source: 'the provided contents', value: undefined}
    }

    if (options?.checkFile && (await this.resolvesToFile(value))) {
      try {
        const contents = await readFile(value, 'utf8')
        return {source: `"${value}"`, value: contents}
      } catch {
        return this.error(`Could not read file at "${value}"`)
      }
    }

    return {source: 'the provided contents', value}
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

  private async resolvesToFile(value: string): Promise<boolean> {
    try {
      const stats = await stat(value)
      return stats.isFile()
    } catch {
      return false
    }
  }
}
