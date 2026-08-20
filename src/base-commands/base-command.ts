import {Command, Flags} from '@oclif/core'

import {getApiErrorMessage} from '../lib/api-error.js'
import {writeErrorReport} from '../lib/error-report.js'
import {Spinner} from '../lib/progress.js'
import {describeRateLimitWait, setRateLimitListener} from '../lib/rate-limiter.js'

const ISSUES_URL = 'https://github.com/amplience/workforce-cli/issues'

/**
 * Base class for every command in the CLI. It centralises error handling so
 * that:
 *
 * - Known API errors are rendered as short, friendly messages.
 * - Any other (unexpected) error is written to a persistent log file with rich
 *   debugging context, and the user is told where the report is and how to
 *   report the issue.
 *
 * Commands that need the default profile should extend `BaseCommandWithProfile`
 * (which extends this class) instead.
 */
export abstract class BaseCommand extends Command {
  static baseFlags = {
    verbose: Flags.boolean({
      description: 'Print the full stack trace when an unexpected error occurs',
      required: false,
    }),
  }

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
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
   * Whether the user asked for verbose output, either with the `--verbose` flag
   * or by setting the `DEBUG` environment variable.
   */
  protected isVerbose(): boolean {
    return Boolean(process.env.DEBUG) || this.argv.includes('--verbose')
  }

  /**
   * Run `fn` behind a spinner showing `message`, suppressed under `--json`.
   * `fn` receives an `update` callback so it can report incremental progress
   * (e.g. a running count) while it runs.
   */
  protected async withProgress<T>(message: string, fn: (update: (text: string) => void) => Promise<T>): Promise<T> {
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
