import {confirm} from '@inquirer/prompts'
import {Command, Flags, type Interfaces} from '@oclif/core'
import {openSync} from 'node:fs'
import {readFile, stat} from 'node:fs/promises'
import tty from 'node:tty'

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
  private terminalStdin?: tty.ReadStream

  protected async confirm(message = 'Are you sure?', defaultValue = true): Promise<boolean> {
    if (this.flags.force) {
      return defaultValue
    }

    return confirm({default: defaultValue, message})
  }

  public async finally(error: Error | undefined): Promise<void> {
    // If we re-attached the controlling terminal in readStdin, close it now so
    // its open file descriptor doesn't keep the event loop alive and prevent
    // the process from exiting.
    if (this.terminalStdin !== undefined) {
      this.terminalStdin.destroy()
      this.terminalStdin = undefined
    }

    await super.finally(error)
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
   */
  protected async resolveFlagBoolean(
    flagName: string,
    options?: {
      /** The value to use if the flag is not provided */
      default?: boolean
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<boolean>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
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
   * These are to specify the overloads for the resolveFlagFile method. The
   * value type defaults to `string` but can be `number` for integer flags.
   * If options.required is true, the return value will be {source: string; value: V}.
   * If options.required is false or undefined, the return value will be {source: string; value: undefined | V}.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required: true
    },
  ): Promise<{source: string; value: V}>
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required?: boolean
    },
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so.
   * If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required?: boolean
    },
  ): Promise<{source: string; value: undefined | V}> {
    let value = this.flags[flagName] as undefined | V

    if (value === '-') {
      value = (await this.readStdin()) as V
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
    options: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required: true
    },
  ): Promise<{source: string; value: V}>
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required?: boolean
    },
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so.
   * If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   */
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: {
      /** A function to prompt the user for a value if the flag is not provided */
      prompt?: () => Promise<undefined | V>
      /** Ensures a value is provided or prompted for. Will throw when `--force` is used with no flag value */
      required?: boolean
    },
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

  /**
   * Reads all data piped to stdin and returns it as a UTF-8 string.
   *
   * Reading piped stdin consumes it to EOF. If a later interactive prompt
   * (e.g. `this.confirm()`) then read from the same stream it would receive
   * EOF immediately and throw, so once the pipe is drained we re-point
   * `process.stdin` at the controlling terminal (`/dev/tty` on POSIX,
   * `\\.\CONIN$` on Windows) — which is a different source from the pipe —
   * allowing prompts to keep working. When stdin is already an interactive
   * terminal there is nothing to read, so we error rather than hang waiting
   * for input that will never arrive.
   */
  private async readStdin(): Promise<string> {
    const {stdin} = process

    if (stdin.isTTY) {
      this.error('No input was piped to stdin. Provide a value or pipe data when using "-".')
    }

    stdin.setEncoding('utf8')

    let data = ''
    for await (const chunk of stdin) {
      data += chunk
    }

    this.reattachTerminalStdin()

    return data
  }

  /**
   * Re-point `process.stdin` at the controlling terminal so interactive
   * prompts continue to work after the piped stdin has been consumed.
   *
   * The controlling terminal is exposed under a different device name per
   * platform: POSIX systems use `/dev/tty`, while Windows exposes the console
   * input buffer as `\\.\CONIN$`. Only attempted when output is an interactive
   * terminal (so there is a user to prompt). If the terminal cannot be opened
   * we leave stdin untouched; non-interactive uses (e.g. `--force`) are
   * unaffected, and prompts that genuinely require input will simply fail.
   */
  private reattachTerminalStdin(): void {
    if (!process.stdout.isTTY) {
      return
    }

    const terminalDevice = process.platform === 'win32' ? String.raw`\\.\CONIN$` : '/dev/tty'

    try {
      const fd = openSync(terminalDevice, 'r')
      const terminalStdin = new tty.ReadStream(fd)

      // Keep a reference so finally() can close it; the open handle would
      // otherwise keep the event loop alive and stop the process exiting.
      this.terminalStdin = terminalStdin

      Object.defineProperty(process, 'stdin', {
        configurable: true,
        enumerable: true,
        get: () => terminalStdin,
      })
    } catch {
      // No controlling terminal available; leave stdin as-is.
    }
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
