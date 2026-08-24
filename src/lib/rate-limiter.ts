/** Initial backoff applied after the first 429 response, doubled on each retry. */
const BASE_BACKOFF_MS = 1000

/** Number of times a rate-limited (429) request is retried before giving up. */
const MAX_RETRIES = 8

export type RateLimiter = {
  /** React to a 429: waits with exponential backoff (capped at one window), returning `false` once `attempt` exhausts the retry budget. */
  handleRateLimited: (attempt: number, onWait?: (waitMs: number) => void) => Promise<boolean>
  /** The retry budget passed to `handleRateLimited`, resolved from `RateLimiterOptions.maxRetries`. */
  maxRetries: number
  /** Queue behind other in-flight callers and wait until issuing a request would stay within the sliding window. */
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
 *
 * `throttle()` enqueues its caller and `drainQueue()` releases queued callers
 * one at a time, so concurrent calls queue up behind each other instead of
 * each one racing to compute its own slot.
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

  const discardExpiredRequestTimes = (): void => {
    while (requestTimes.length > 0 && now() - requestTimes[0] >= windowMs) {
      requestTimes.shift()
    }
  }

  // Wait time for a slot right now, based only on requests already recorded — recording a new one is drainQueue()'s job.
  const nextWaitMs = (): number => {
    discardExpiredRequestTimes()

    const used = requestTimes.length

    if (used < burstRequests) {
      return 0
    }

    const oldestExpiresIn = requestTimes[0] + windowMs - now()

    if (used >= maxRequests) {
      return oldestExpiresIn
    }

    const remaining = maxRequests - used
    const spacing = Math.max(steadySpacingMs, oldestExpiresIn / remaining)
    return requestTimes[used - 1] + spacing - now()
  }

  type QueuedRequest = {onWait?: (waitMs: number) => void; resolve: () => void}

  const requestQueue: QueuedRequest[] = []
  let isDraining = false

  const drainQueue = async (): Promise<void> => {
    if (isDraining) {
      return
    }

    isDraining = true
    try {
      while (requestQueue.length > 0) {
        const waitMs = nextWaitMs()

        if (waitMs > 0) {
          requestQueue[0].onWait?.(waitMs)
          // eslint-disable-next-line no-await-in-loop
          await sleep(waitMs)
        }

        requestTimes.push(now())
        requestQueue.shift()?.resolve()
      }
    } finally {
      isDraining = false
    }
  }

  return {
    async handleRateLimited(attempt: number, onWait?: (waitMs: number) => void): Promise<boolean> {
      if (attempt >= maxRetries) {
        return false
      }

      // The API doesn't say when capacity frees up, so estimate with exponential backoff, capped at one window.
      const delay = Math.min(windowMs, baseBackoffMs * 2 ** attempt)
      onWait?.(delay)
      await sleep(delay)

      discardExpiredRequestTimes()
      return true
    },

    maxRetries,

    async throttle(onWait?: (waitMs: number) => void): Promise<void> {
      const ready = new Promise<void>((resolve) => {
        requestQueue.push({onWait, resolve})
      })

      // drainQueue() only resolves once the whole queue is empty, not just this caller's turn, so it isn't awaited here.
      drainQueue().catch(() => {})

      await ready
    },
  }
}

/** A pause a rate-limited call is about to take while backing off from a 429. */
export type RateLimitWait = {
  /** Zero-based retry attempt. */
  attempt: number
  /** The retry budget the attempt is counted against, i.e. the limiter's `maxRetries`. */
  maxRetries: number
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
export function describeRateLimitWait({attempt, maxRetries}: RateLimitWait): (secondsLeft: number) => string {
  return (secondsLeft) =>
    `Rate limited by the API — retrying in ${secondsLeft}s (attempt ${attempt + 1}/${maxRetries})...`
}
