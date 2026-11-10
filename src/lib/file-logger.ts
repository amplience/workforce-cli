import {createWriteStream, mkdirSync, type WriteStream} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'

export type LogLevel = 'error' | 'info'

/** The log file a command writes to when `--log-file` is not given. */
export function getDefaultLogFilePath(profileName: string, commandId: string): string {
  const commandName = commandId.trim().replaceAll(/[\s:]+/g, '-')
  return path.join(homedir(), '.amplience', 'workforce', 'logs', profileName, `${commandName}.log`)
}

/**
 * Appends a timestamped, levelled log to a file. Each run starts with a `#`
 * header line so successive appends to the same file stay distinguishable, and
 * every subsequent line is prefixed with an ISO-8601 timestamp and a level tag
 * (`[INFO] ` or `[ERROR]`). Suitable for any long-running command that wants an
 * optional persistent action log (imports, exports, and similar).
 */
export class FileLogger {
  private ended: Promise<void> | undefined
  private error: Error | undefined

  private constructor(private readonly stream: WriteStream) {
    stream.on('error', (error: Error) => {
      this.error ??= error
    })
  }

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

  /** Flush and close the underlying file descriptor. */
  close(): Promise<void> {
    this.ended ??= new Promise((resolve, reject) => {
      if (this.error !== undefined) {
        reject(this.error)
        return
      }

      const onClose = (): void => {
        this.stream.off('error', onError)
        resolve()
      }

      const onError = (error: Error): void => {
        this.stream.off('close', onClose)
        reject(error)
      }

      this.stream.once('close', onClose)
      this.stream.once('error', onError)
      this.stream.end()
    })

    return this.ended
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
