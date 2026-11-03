const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const INTERVAL_MS = 80
const COUNTDOWN_TICK_MS = 1000
/** Waits shorter than this aren't worth showing a countdown for. */
const MIN_COUNTDOWN_MS = 1000

/**
 * Animated terminal spinner that writes to stderr.
 *
 * On an interactive TTY the spinner frame rotates in-place. On a non-TTY
 * (CI, piped output) each state change is written as a plain line so the log
 * still captures meaningful progress without ANSI escape sequences.
 *
 * Because progress is written to stderr, stdout remains clean for piped data
 * and `--json` output.
 */
export class Spinner {
  private countdownBaseMessage?: string
  private countdownTimer?: NodeJS.Timeout
  private details: ((frame: string) => string[]) | string[] = []
  private drawnDetails = 0
  private frameIndex = 0
  private message: string
  private stopped = true
  private timer?: NodeJS.Timeout

  constructor(message: string) {
    this.message = message
  }

  /**
   * Show a live countdown (ticking every second) while the caller waits out
   * something, then restore the text that was showing before. This is
   * fire-and-forget — the actual wait is driven by the caller; this method
   * only drives the display.
   */
  countdown(totalMs: number, describe: (secondsLeft: number) => string): void {
    if (totalMs < MIN_COUNTDOWN_MS) {
      return
    }

    if (!this.isLive()) {
      this.update(describe(Math.ceil(totalMs / 1000)))
      return
    }

    if (this.countdownTimer === undefined) {
      this.countdownBaseMessage = this.message
    } else {
      clearInterval(this.countdownTimer)
    }

    let remainingMs = totalMs
    this.message = describe(Math.ceil(remainingMs / 1000))
    this.countdownTimer = setInterval(() => {
      remainingMs -= COUNTDOWN_TICK_MS
      if (remainingMs <= 0) {
        clearInterval(this.countdownTimer)
        this.countdownTimer = undefined
        this.message = this.countdownBaseMessage ?? this.message
        this.countdownBaseMessage = undefined
        return
      }

      this.message = describe(Math.ceil(remainingMs / 1000))
    }, COUNTDOWN_TICK_MS)
  }

  /**
   * Stop the spinner and optionally print a failure line prefixed with `✗`.
   */
  fail(finalMessage?: string): void {
    this.pause()
    this.stopped = true

    if (finalMessage) {
      process.stderr.write(`✗ ${finalMessage}\n`)
    }
  }

  /**
   * Write a permanent log line without stopping the spinner.
   * On a TTY: clears the spinner line, prints the message, then redraws the
   * spinner. On a non-TTY: just prints the message.
   */
  persist(message: string): void {
    if (this.isLive() && !this.stopped) {
      this.pause()
      process.stderr.write(`${message}\n`)
      this.render()
      this.timer = setInterval(() => this.render(), INTERVAL_MS)
    } else {
      process.stderr.write(`${message}\n`)
    }
  }

  /**
   * Show rows under the spinner line, replacing any shown before. Only drawn on a TTY, where they can be
   * redrawn in place; elsewhere there is no way to take a row back, so nothing is written. A function is called
   * on every redraw with the current spinner frame, for rows that change with time or spin alongside it.
   */
  setDetails(lines: ((frame: string) => string[]) | string[]): void {
    this.details = lines
  }

  /**
   * Start the spinner. Returns `this` for chaining.
   * On a TTY the spinner animates; on a non-TTY the initial message is printed.
   */
  start(): this {
    this.stopped = false
    if (this.isLive()) {
      this.render()
      this.timer = setInterval(() => this.render(), INTERVAL_MS)
    } else if (this.message) {
      process.stderr.write(`${this.message}...\n`)
    }

    return this
  }

  /**
   * Stop the spinner and optionally print a final success line.
   */
  stop(finalMessage?: string): void {
    this.pause()
    this.stopped = true

    if (finalMessage) {
      process.stderr.write(`${finalMessage}\n`)
    }
  }

  /**
   * Update the spinner text. On a TTY the line is overwritten; on a non-TTY
   * the new message is printed as a plain line.
   */
  update(message: string): void {
    this.message = message
    if (!this.isLive()) {
      process.stderr.write(`${message}\n`)
    }
  }

  private isLive(): boolean {
    return Boolean(process.stderr.isTTY)
  }

  private pause(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer)
      this.timer = undefined
    }

    if (this.countdownTimer !== undefined) {
      clearInterval(this.countdownTimer)
      this.countdownTimer = undefined
    }

    if (this.isLive()) {
      const up = this.drawnDetails > 0 ? `\u001B[${this.drawnDetails}A` : ''
      this.drawnDetails = 0
      process.stderr.write(`${up}\r\u001B[J`)
    }
  }

  private render(): void {
    const frame = FRAMES[this.frameIndex % FRAMES.length]
    this.frameIndex++
    const width = process.stderr.columns
    const lines = typeof this.details === 'function' ? this.details(frame) : this.details
    const rows = lines.map((row) => (width ? row.slice(0, width - 1) : row))
    const up = this.drawnDetails > 0 ? `\u001B[${this.drawnDetails}A` : ''
    const frameLines = [`${frame} ${this.message}`, ...rows].map((line) => `\r\u001B[K${line}`).join('\n')
    // Rows left over from a longer block sit below the cursor once the last row has been written.
    const clearBelow = this.drawnDetails > rows.length ? '\u001B[J' : ''
    process.stderr.write(`${up}${frameLines}${clearBelow}`)
    this.drawnDetails = rows.length
  }
}
