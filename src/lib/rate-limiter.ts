/** Initial backoff applied after the first 429 response, doubled on each retry. */
const BASE_BACKOFF_MS = 1000

/** Number of times a rate-limited (429) request is retried before giving up. */
const MAX_RETRIES = 5

export type RateLimiter = {
  /**
   * React to a 429 response. Waits using exponential backoff (capped at one
   * window) and returns `true` if the caller should retry, or `false` once the
   * retry budget for the given zero-based `attempt` is exhausted. `onWait`, if
   * given, is called with the wait duration in milliseconds just before waiting.
   */
  handleRateLimited: (attempt: number, onWait?: (waitMs: number) => void) => Promise<boolean>
  /**
   * Block until issuing a request would not exceed the configured limit within
   * the sliding window, then record the request's timestamp. `onWait`, if
   * given, is called with the wait duration in milliseconds just before waiting.
   */
  throttle: (onWait?: (waitMs: number) => void) => Promise<void>
}

export type RateLimiterOptions = {
  /** Initial backoff in milliseconds after a 429, doubled on each retry. */
  baseBackoffMs?: number
  /** Requests allowed to fire at full speed before pacing kicks in. Defaults to `maxRequests` (no pacing). */
  burstRequests?: number
  /** Maximum number of requests permitted within `windowMs`. */
  maxRequests: number
  /** Number of retries permitted after a 429 before giving up. */
  maxRetries?: number
  /** Returns the current time in milliseconds. Injectable for testing. */
  now?: () => number
  /** Suspends execution for the given number of milliseconds. Injectable for testing. */
  sleep?: (ms: number) => Promise<void>
  /** Length of the sliding window in milliseconds. */
  windowMs: number
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * Create a rate limiter that proactively keeps requests within `maxRequests`
 * per `windowMs`, and reactively backs off when the API reports a 429.
 *
 * Up to `burstRequests` fire back to back; after that, requests are paced so
 * the remaining budget is spread over the remaining window instead of all
 * being used up front and then stalling until the window rolls over.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const {maxRequests, windowMs} = options
  const baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS
  const burstRequests = options.burstRequests ?? maxRequests
  const maxRetries = options.maxRetries ?? MAX_RETRIES
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? defaultSleep
  const steadySpacingMs = windowMs / maxRequests

  const requestTimes: number[] = []

  // Discard timestamps that have aged out of the window.
  const prune = (): void => {
    while (requestTimes.length > 0 && now() - requestTimes[0] >= windowMs) {
      requestTimes.shift()
    }
  }

  return {
    async handleRateLimited(attempt: number, onWait?: (waitMs: number) => void): Promise<boolean> {
      if (attempt >= maxRetries) {
        return false
      }

      // The API does not tell us when capacity frees up, so estimate it with
      // exponential backoff, never waiting longer than a single window.
      const delay = Math.min(windowMs, baseBackoffMs * 2 ** attempt)
      onWait?.(delay)
      await sleep(delay)

      // The wait may have aged earlier requests out of the window.
      prune()
      return true
    },

    async throttle(onWait?: (waitMs: number) => void): Promise<void> {
      prune()

      const waitMs = nextWaitMs()

      if (waitMs > 0) {
        onWait?.(waitMs)
        await sleep(waitMs)
        prune()
      }

      requestTimes.push(now())

      function nextWaitMs(): number {
        const used = requestTimes.length

        if (used < burstRequests) {
          return 0
        }

        const oldestExpiresIn = requestTimes[0] + windowMs - now()

        if (used >= maxRequests) {
          // Hard cap: wait for the oldest request to age out of the window.
          return oldestExpiresIn
        }

        // Past the burst but under the cap: spread the remaining budget over
        // the time left in the window instead of firing immediately.
        const remaining = maxRequests - used
        const spacing = Math.max(steadySpacingMs, oldestExpiresIn / remaining)
        return requestTimes[used - 1] + spacing - now()
      }
    },
  }
}

/** A pause a rate-limited call is about to take, either proactively or reacting to a 429. */
export type RateLimitWait = {
  /** Zero-based retry attempt, present only when reacting to a 429 (absent for proactive throttling). */
  attempt?: number
  waitMs: number
}

export type RateLimitListener = (wait: RateLimitWait) => void

let rateLimitListener: RateLimitListener = () => {}

/**
 * Subscribe to rate-limit waits fired via `notifyRateLimitListener`, e.g. to
 * surface a countdown while one is in progress. Returns the previous listener
 * so a caller can restore it once it's done observing (supports nesting).
 */
export function setRateLimitListener(listener: RateLimitListener): RateLimitListener {
  const previous = rateLimitListener
  rateLimitListener = listener
  return previous
}

/** Notify the currently subscribed listener of a rate-limit wait. */
export function notifyRateLimitListener(wait: RateLimitWait): void {
  rateLimitListener(wait)
}

/** Build a human-readable countdown message for a rate-limit wait, given the seconds remaining. */
export function describeRateLimitWait(wait: RateLimitWait): (secondsLeft: number) => string {
  if (wait.attempt === undefined) {
    return (secondsLeft) => `Rate limit reached — resuming in ${secondsLeft}s...`
  }

  const {attempt} = wait
  return (secondsLeft) =>
    `Rate limited by the API — retrying in ${secondsLeft}s (attempt ${attempt + 1}/${MAX_RETRIES})...`
}
