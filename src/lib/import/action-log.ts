import type {FileLogger} from '../file-logger.js'
import type {Spinner} from '../progress.js'

import {DRY_RUN_PREFIX} from './summary.js'

export type EmitActionLogOptions = {
  dryRun: boolean
  failed: boolean
  lines: string[]
  log: FileLogger | undefined
  spinner: Spinner
}

/**
 * Emit the formatted result lines for a single processed item to both the
 * optional file log and the terminal.
 *
 * The file log records every line — for a failed item the final line (the
 * failure message) is written at `error` level and any preceding lines at
 * `info`; for a successful item every line is written at `info`.
 *
 * On an interactive terminal only failures are surfaced (via the spinner) to
 * avoid flooding the display; on a non-TTY (CI, piped output) every line is
 * written to stderr so progress is still captured.
 */
export function emitActionLog({dryRun, failed, lines, log, spinner}: EmitActionLogOptions): void {
  if (dryRun) {
    lines = lines.map((l) => `${DRY_RUN_PREFIX}${l}`)
  }

  if (log !== undefined) {
    const infoLines = failed ? lines.slice(0, -1) : lines
    const errorLines = failed ? lines.slice(-1) : []
    if (infoLines.length > 0) log.write(infoLines)
    if (errorLines.length > 0) log.write(errorLines, 'error')
  }

  if (process.stderr.isTTY) {
    if (failed) {
      spinner.persist(lines.at(-1) as string)
    }

    return
  }

  for (const line of lines) {
    process.stderr.write(`${line}\n`)
  }
}
