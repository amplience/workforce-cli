import {createWriteStream, mkdirSync, type WriteStream} from 'node:fs'
import path from 'node:path'

type LogLevel = 'error' | 'info'

/**
 * Appends a timestamped, levelled log to a file. Each run starts with a `#`
 * header line so successive appends to the same file stay distinguishable, and
 * every subsequent line is prefixed with an ISO-8601 timestamp and a level tag
 * (`[INFO] ` or `[ERROR]`). Suitable for any long-running command that wants an
 * optional persistent action log (imports, exports, and similar).
 */
export class FileLogger {
  private constructor(private readonly stream: WriteStream) {}

  /**
   * Open a log for the given file, writing the run header. Returns `undefined`
   * when no log file is requested so callers can treat logging as optional.
   */
  static open(logFile: string | undefined, header: string): FileLogger | undefined {
    if (logFile === undefined) {
      return undefined
    }

    mkdirSync(path.dirname(path.resolve(logFile)), {recursive: true})
    const stream = createWriteStream(logFile, {flags: 'a'})
    stream.write(`# ${new Date().toISOString()} — ${header}\n`)

    return new FileLogger(stream)
  }

  /** Flush and close the underlying stream. Resolves once the file is written. */
  close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.stream.on('error', reject)
      this.stream.end(resolve)
    })
  }

  /** Write each line with the current timestamp and the given level tag. */
  write(lines: string[], level: LogLevel = 'info'): void {
    const timestamp = new Date().toISOString()
    const tag = level === 'error' ? '[ERROR]' : '[INFO] '
    for (const line of lines) {
      this.stream.write(`${timestamp} ${tag} ${line}\n`)
    }
  }
}
