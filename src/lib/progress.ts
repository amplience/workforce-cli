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
  /** The spinner currently on screen, if any — lets low-level code (e.g. the rate limiter) reach it. */
  private static current: Spinner | undefined
  private countdownBaseMessage?: string
  private countdownTimer?: NodeJS.Timeout
  private frameIndex = 0
  private message: string
  private timer?: NodeJS.Timeout

  constructor(message: string) {
    this.message = message
  }

  /** The spinner most recently started that hasn't stopped yet, if any. */
  static getCurrent(): Spinner | undefined {
    return Spinner.current
  }

  /**
   * Stop the spinner and optionally print a failure line prefixed with `✗`.
   */
  fail(finalMessage?: string): void {
    this.pause()
    if (Spinner.current === this) {
      Spinner.current = undefined
    }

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
    if (this.isLive()) {
      this.pause()
      process.stderr.write(`${message}\n`)
      this.render()
      this.timer = setInterval(() => this.render(), INTERVAL_MS)
    } else {
      process.stderr.write(`${message}\n`)
    }
  }

  /**
   * Show a live countdown (ticking every second) while the caller waits out a
   * rate-limit pause, then restore the text that was showing before. This is
   * fire-and-forget — the actual wait is driven by the caller; this method
   * only drives the display.
   */
  rateLimitCountdown(totalMs: number, describe: (secondsLeft: number) => string): void {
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
   * Start the spinner. Returns `this` for chaining.
   * On a TTY the spinner animates; on a non-TTY the initial message is printed.
   */
  start(): this {
    Spinner.current = this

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
    if (Spinner.current === this) {
      Spinner.current = undefined
    }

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
      process.stderr.write('\r\u001B[K')
    }
  }

  private render(): void {
    const frame = FRAMES[this.frameIndex % FRAMES.length]
    this.frameIndex++
    process.stderr.write(`\r\u001B[K${frame} ${this.message}`)
  }
}
