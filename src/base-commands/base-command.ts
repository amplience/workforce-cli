import {Command, Flags, type Interfaces} from '@oclif/core'
import {openSync} from 'node:fs'
import {readFile, stat} from 'node:fs/promises'
import tty from 'node:tty'

import {getApiErrorMessage} from '../lib/api-error.js'
import {prepareOutputDir} from '../lib/dependencies/dependency-writer.js'
import {writeErrorReport} from '../lib/error-report.js'
import {Spinner} from '../lib/progress.js'
import {confirm, input, password} from '../lib/prompts.js'
import {describeRateLimitWait, setRateLimitListener} from '../lib/rate-limiter.js'

const ISSUES_URL = 'https://github.com/amplience/workforce-cli/issues'

/** Exit code used for deliberate user aborts (declining a confirmation, Ctrl-C at a prompt). */
const ABORT_EXIT_CODE = 130

export type CommandFlags<T extends typeof Command> = Interfaces.InferredFlags<
  (typeof BaseCommand)['baseFlags'] & T['flags']
>
export type CommandArgs<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

interface ResolveFlagOptions<V extends number | string = string, R extends boolean = false> {
  /** A function to prompt the user for a value if the flag is not provided */
  prompt?: () => Promise<undefined | V>
  /** Ensures a value is provided or prompted for. Throws when no value is given and prompting isn't possible */
  required?: R
}

/**
 * Base class for every command in the CLI. It centralises error handling so
 * that:
 *
 * - Known API errors are rendered as short, friendly messages.
 * - Any other (unexpected) error is written to a persistent log file with rich
 *   debugging context, and the user is told where the report is and how to
 *   report the issue.
 *
 * Also parses flags/args into `this.flags`/`this.args` and provides
 * `resolveFlagValue`/`resolveFlagFile` helpers (including
 * stdin/file resolution) so commands that don't need the default profile can
 * still use them without extending `BaseCommandWithProfile`.
 *
 * Commands that need the default profile should extend `BaseCommandWithProfile`
 * (which extends this class) instead.
 */
export abstract class BaseCommand<T extends typeof Command = typeof Command> extends Command {
  static baseFlags = {
    'no-input': Flags.boolean({
      description: 'Never prompt for input; fail if required input is missing',
      required: false,
    }),
    verbose: Flags.boolean({
      description: 'Print the full stack trace when an unexpected error occurs',
      required: false,
    }),
  }
  protected args!: CommandArgs<T>
  protected flags!: CommandFlags<T>
  private stdinCache?: string
  private terminalStdin?: tty.ReadStream

  /**
   * Print `message` to stderr and exit with a distinct, non-error code. Used for
   * deliberate user aborts (declining a confirmation, Ctrl-C at a prompt) so they
   * don't render as a red `Error:` or get treated as an unexpected failure.
   */
  protected abort(message = 'Aborted'): never {
    this.logToStderr(message)
    this.exit(ABORT_EXIT_CODE)
  }

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    // Ctrl-C while answering a prompt: exit quietly rather than reporting it as a crash.
    if (isExitPromptError(err)) {
      return this.abort()
    }

    // A deliberate abort (e.g. declining a confirmation prompt) raised via `abort()`
    // — already told the user, nothing unexpected to report.
    if (isAbortError(err)) {
      return super.catch(err)
    }

    // A CLIError is one we raised deliberately via `this.error()`; it already
    // carries a user-facing message, so let oclif render it as-is. We still
    // persist a report so every failure is captured in the log.
    if (isCliError(err)) {
      this.writeReport(err)
      return super.catch(err)
    }

    // Known API errors (e.g. network failures, auth failures) get a short,
    // friendly message, but we still persist a detailed report so the
    // underlying cause can be inspected.
    const friendlyMessage = getApiErrorMessage(err)
    if (friendlyMessage !== null) {
      this.reportKnownApiError(err, friendlyMessage)
    }

    this.reportUnexpectedError(err)
  }

  /**
   * Ask the user to confirm an action. `--force` skips the prompt; without a
   * terminal (or under `--no-input`) there is nobody to ask, so it errors
   * rather than hanging or silently proceeding.
   */
  protected async confirm(message = 'Are you sure?'): Promise<boolean> {
    if (this.flags.force) {
      return true
    }

    this.requireInteractive('A confirmation is required; re-run with --force to proceed without one')

    // Default to "no" so an accidental Enter never confirms a destructive action.
    return confirm({default: false, message})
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
      baseFlags: (super.ctor as typeof BaseCommand).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      flags: this.ctor.flags,
      strict: this.ctor.strict,
    })
    this.args = args as CommandArgs<T>
    this.flags = flags as CommandFlags<T>
    await this.maybePreReadStdin()
  }

  /**
   * Whether prompting is possible: stderr must be a terminal (that's where
   * prompts render, see `src/lib/prompts.ts`) and `--no-input` must not be set.
   */
  protected isInteractive(): boolean {
    return !this.flags['no-input'] && Boolean(process.stderr.isTTY)
  }

  /**
   * Whether the user asked for verbose output, either with the `--verbose` flag
   * or by setting the `DEBUG` environment variable.
   */
  protected isVerbose(): boolean {
    return Boolean(process.env.DEBUG) || this.argv.includes('--verbose')
  }

  /** Error with `message` when prompting isn't possible, so callers can guard a prompt they can't skip. */
  protected requireInteractive(message: string): void {
    if (!this.isInteractive()) {
      this.error(message)
    }
  }

  /**
   * Resolve a required output-directory flag into an empty, ready-to-write
   * directory: prompt in an interactive terminal, or error with `missingError`
   * when non-interactive. The directory is prepared (created if missing, required
   * empty otherwise), erroring with the underlying message or `prepareError`.
   */
  protected async resolveEmptyDirectory(options: {
    flagName: string
    missingError: string
    prepareError: string
    promptMessage: string
  }): Promise<string> {
    let dir = (this.flags as Record<string, unknown>)[options.flagName] as string | undefined
    if (dir === undefined) {
      if (!this.isInteractive()) {
        return this.error(options.missingError)
      }

      dir = await input({message: options.promptMessage})
    }

    try {
      await prepareOutputDir(dir)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : options.prepareError)
    }

    return dir
  }

  /**
   * These are to specify the overloads for the resolveFlagFile method. The
   * value type defaults to `string` but can be `number` for integer flags.
   * If options.required is true, the return value will be {source: string; value: V}.
   * If options.required is false or undefined, the return value will be {source: string; value: undefined | V}.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options: ResolveFlagOptions<V, true>,
  ): Promise<{source: string; value: V}>
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, boolean>,
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value, optionally checking if it is a path to a file and reading the file contents if so.
   * If the flag is not provided, it will prompt the user for a value if a prompt function is provided.
   */
  protected async resolveFlagFile<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, boolean>,
  ): Promise<{source: string; value: undefined | V}> {
    let value = this.flags[flagName] as undefined | V

    if (value === '-') {
      value = (this.stdinCache ?? (await this.readStdin())) as V
      return {source: 'stdin', value}
    }

    if (value === undefined && options?.prompt && this.isInteractive()) {
      value = await options.prompt()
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
    options: ResolveFlagOptions<V, true>,
  ): Promise<{source: string; value: V}>
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, boolean>,
  ): Promise<{source: string; value: undefined | V}>
  /**
   * Resolves a flag value. If the flag is not provided, it prompts the user when a
   * prompt function is given and the session is interactive.
   */
  protected async resolveFlagValue<V extends number | string = string>(
    flagName: string,
    options?: ResolveFlagOptions<V, boolean>,
  ): Promise<{source: string; value: undefined | V}> {
    let value = this.flags[flagName] as undefined | V

    if (value === undefined && options?.prompt && this.isInteractive()) {
      value = await options.prompt()
    }

    if (value === undefined) {
      if (options?.required) {
        return this.error(`The --${flagName} flag is required`)
      }

      return {source: 'the provided contents', value: undefined}
    }

    return {source: 'the provided contents', value}
  }

  protected async resolveSecret(options: {prompt: string; required: true}): Promise<string>
  protected async resolveSecret(options?: {prompt?: string; required?: boolean}): Promise<string | undefined>
  /**
   * Resolves a secret supplied via `--secret-file` (a path, or "-" for stdin), rejecting an inline `--secret`
   * so it never reaches shell history. With `prompt`, falls back to a masked prompt when interactive; a blank
   * answer yields `undefined` unless `required`. Needs the flags from `secretFlags()`.
   */
  protected async resolveSecret(options: {prompt?: string; required?: boolean} = {}): Promise<string | undefined> {
    const {value: secretFromFile} = await this.resolveFlagFile('secret-file')

    if (secretFromFile !== undefined) {
      // A file normally ends with a newline that isn't part of the secret and would break signature verification.
      // Deliberately not `.trim()`: a signing secret is arbitrary text, so leading or trailing spaces may be part
      // of it and trimming them would silently break signature verification.
      const secret = secretFromFile.replace(/\r?\n$/, '')

      if (secret === '') {
        this.error('The webhook secret must not be empty')
      }

      return secret
    }

    if (this.flags.secret !== undefined) {
      this.error(
        'Passing --secret directly exposes it in shell history and process listings. Use --secret-file instead (accepts a file path or "-" for stdin).',
      )
    }

    const {prompt, required} = options

    if (prompt === undefined) {
      return undefined
    }

    // Resolved as a plain value rather than a file: a typed secret must never be read as a file path.
    const {value} = await this.resolveFlagValue('secret-file', {
      prompt: () => password({mask: true, message: prompt}),
      required,
    })

    if (!value) {
      if (required) {
        this.error('The webhook secret must not be empty')
      }

      return undefined
    }

    return value
  }

  /**
   * Run `fn` behind a spinner showing `message`, suppressed under `--json`.
   * `fn` receives an `update` callback so it can report incremental progress
   * (e.g. a running count) while it runs.
   */
  protected async withProgress<R>(message: string, fn: (update: (text: string) => void) => Promise<R>): Promise<R> {
    if (this.jsonEnabled()) {
      return fn(() => {})
    }

    const spinner = new Spinner(message).start()
    const previousListener = setRateLimitListener((wait) => spinner.countdown(wait.waitMs, describeRateLimitWait(wait)))

    try {
      const result = await fn((text) => spinner.update(text))
      spinner.stop()
      return result
    } catch (error) {
      spinner.fail()
      throw error
    } finally {
      setRateLimitListener(previousListener)
    }
  }

  private looksLikeFilePath(value: string): boolean {
    // Values starting with JSON delimiters (`"`, `{`, `[`) are always raw content.
    if (/^["{[]/.test(value)) return false
    // True when value looks like a file path rather than raw content:
    // no whitespace, and either contains a path separator or has a file extension.
    return !/\s/.test(value) && (/[/\\]/.test(value) || /^[.~]/.test(value) || /\.[a-z]{1,8}$/i.test(value))
  }

  /**
   * Pre-reads stdin in init() if any flag uses the "-" sentinel, so the
   * terminal is re-attached before interactive prompts run in run(). This
   * makes the resolution order of flags irrelevant — commands no longer need
   * to resolve the stdin flag first.
   */
  private async maybePreReadStdin(): Promise<void> {
    const hasStdinFlag = Object.values(this.flags as Record<string, unknown>).includes('-')
    if (hasStdinFlag) {
      this.stdinCache = await this.readStdin()
    }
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
   * Re-point `process.stdin` at the controlling terminal (`/dev/tty` on POSIX,
   * `\\.\CONIN$` on Windows) so prompts can still read input after piped stdin
   * has been drained. Only done when stderr is a TTY — that's where prompts are
   * shown (see `src/lib/prompts.ts`), and stdout is often redirected to a file.
   * If no controlling terminal can be opened, stdin is left as-is.
   */
  private reattachTerminalStdin(): void {
    if (!process.stderr.isTTY) {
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

  /**
   * Persist a report for a known API error and render its friendly message,
   * pointing the user at the report so the underlying cause can be inspected.
   */
  private reportKnownApiError(err: Error, friendlyMessage: string): never {
    const logPath = this.writeReport(err)

    const parts = [friendlyMessage]

    if (logPath) {
      parts.push(`A detailed report has been saved to:\n  ${logPath}`)
    }

    if (!this.isVerbose()) {
      parts.push('Re-run with --verbose (or set DEBUG=1) to print the full stack trace.')
    }

    this.error(parts.join('\n\n'), {exit: 1})
  }

  private reportUnexpectedError(err: Error): never {
    const logPath = this.writeReport(err)

    const parts = [`An unexpected error occurred: ${err.message}`]

    if (logPath) {
      parts.push(`A detailed report has been saved to:\n  ${logPath}`)
    }

    parts.push(`Please report this issue${logPath ? ', attaching the report above' : ''}:\n  ${ISSUES_URL}`)

    if (!this.isVerbose()) {
      parts.push('Re-run with --verbose (or set DEBUG=1) to print the full stack trace.')
    }

    this.error(parts.join('\n\n'), {exit: 1})
  }

  private async resolvesToFile(value: string): Promise<boolean> {
    try {
      const stats = await stat(value)
      return stats.isFile()
    } catch {
      return false
    }
  }

  /**
   * Write a detailed error report to the persistent log and, when running
   * verbosely, print the stack trace to stderr. Returns the log path, or
   * `undefined` if the report could not be written.
   */
  private writeReport(err: Error): string | undefined {
    const logPath = writeErrorReport({
      argv: this.argv,
      commandId: this.id,
      error: err,
      version: this.config.version,
    })

    if (this.isVerbose() && err.stack) {
      this.logToStderr(err.stack)
    }

    return logPath
  }
}

/**
 * Whether the error was raised by oclif's `this.error()` helper (a `CLIError`),
 * as opposed to an unexpected runtime error. CLIErrors are marked with an
 * `oclif` property.
 */
function isCliError(err: unknown): boolean {
  return err instanceof Error && 'oclif' in err
}

/** Whether the error is the `ExitError` thrown by `abort()`, as opposed to any other CLIError. */
function isAbortError(err: unknown): boolean {
  return isCliError(err) && (err as Error & {oclif?: {exit?: number}}).oclif?.exit === ABORT_EXIT_CODE
}

/**
 * Whether the error is `@inquirer/prompts`' `ExitPromptError`, thrown when the user
 * presses Ctrl-C while answering a prompt. Checked by name rather than `instanceof`
 * since `@inquirer/core` (where it's defined) isn't a direct dependency.
 */
function isExitPromptError(err: unknown): boolean {
  return err instanceof Error && err.name === 'ExitPromptError'
}
