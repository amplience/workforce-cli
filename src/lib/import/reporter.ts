import type {LogLevel} from '../file-logger.js'
import type {Spinner} from '../progress.js'
import type {ImportOutcome} from './importer.js'

import {FileLogger} from '../file-logger.js'
import {isProblemSkip} from './skipped-entities.js'

/** Whether a run applies its changes or only previews them. */
export type RunMode = 'dry-run' | 'live'

export type ImportReporterOptions = {
  header: string
  logFile: string | undefined
  mode: RunMode
  /** Where terminal messages go — the command supplies its own stderr writer. */
  stderr(message: string): void
}

function describeOutcome(kind: string, label: string, outcome: ImportOutcome): string {
  switch (outcome.action) {
    case 'created': {
      return `Created ${kind} "${label}"`
    }

    case 'deleted': {
      return `Deleted ${kind} "${label}"`
    }

    case 'failed': {
      return `Failed to import ${kind} "${label}": ${outcome.error ?? 'unknown error'}`
    }

    case 'none': {
      return `Reused existing ${kind} "${label}"`
    }

    case 'skipped': {
      return `Skipped ${kind} "${label}"${outcome.reason ? ` (${outcome.reason})` : ''}`
    }

    case 'updated': {
      return `Updated ${kind} "${label}"`
    }
  }
}

function linePrefix(mode: RunMode): string {
  return mode === 'dry-run' ? '[dry-run] ' : ''
}

/**
 * Fans one import message out to its destinations, applying the run's dry-run
 * prefix exactly once. Methods are named by destination rather than by severity
 * because a call site picks the two independently.
 */
export class ImportReporter {
  private spinner: Spinner | undefined

  private constructor(
    readonly prefix: string,
    private readonly log: FileLogger | undefined,
    private readonly stderr: (message: string) => void,
  ) {}

  static open({header, logFile, mode, stderr}: ImportReporterOptions): ImportReporter {
    const prefix = linePrefix(mode)
    return new ImportReporter(prefix, FileLogger.open(logFile, `${prefix}${header}`), stderr)
  }

  /**
   * Route terminal output through a running spinner (or back to plain stderr when
   * passed `undefined`) so a message never collides with the spinner's frame.
   */
  attachSpinner(spinner?: Spinner): void {
    this.spinner = spinner
  }

  /** Flush and close the action log. Safe to call when no log file was requested. */
  async close(): Promise<void> {
    await this.log?.close()
  }

  /** Apply the run's prefix to a message without emitting it. */
  format(message: string): string {
    return `${this.prefix}${message}`
  }

  /**
   * Report what happened to one item. Failures and entities skipped for a problem are shown on the terminal
   * as well as logged; everything else (created, updated, reused...) is only logged, to keep the terminal quiet.
   */
  result(kind: string, label: string, outcome: ImportOutcome): void {
    const line = describeOutcome(kind, label, outcome)
    if (outcome.action === 'failed') {
      this.toTerminalAndLog(line, 'error')
    } else if (isProblemSkip(outcome)) {
      this.toTerminalAndLog(line)
    } else {
      this.toLog([line])
    }
  }

  /** Emit to the log file only. */
  toLog(messages: string[]): void {
    this.log?.write(messages.map((message) => this.format(message)))
  }

  /** Emit to the terminal and the log file. */
  toTerminalAndLog(message: string, level: LogLevel = 'info'): void {
    const line = this.format(message)
    this.writeTerminal(line)
    this.log?.write([line], level)
  }

  private writeTerminal(line: string): void {
    // On a non-TTY the spinner writes plain lines itself, so only the animated case needs it.
    if (this.spinner !== undefined && process.stderr.isTTY) {
      this.spinner.persist(line)
      return
    }

    this.stderr(line)
  }
}
