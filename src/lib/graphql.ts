const GRAPHQL_ENDPOINT = process.env.GRAPHQL_ENDPOINT ?? 'https://api.amplience.net/graphql'

/** Maximum number of GraphQL requests the CLI may issue within `RATE_WINDOW_MS`. */
const MAX_REQUESTS_PER_WINDOW = 60

/** Length of the rate-limit window in milliseconds (one minute). */
const RATE_WINDOW_MS = 60_000

/** Initial backoff applied after the first 429 response, doubled on each retry. */
const BASE_BACKOFF_MS = 1000

/** Number of times a rate-limited (429) request is retried before giving up. */
const MAX_RETRIES = 5

/** HTTP status the API returns when the rate limit has been exceeded. */
const TOO_MANY_REQUESTS = 429

type GraphQlResponse<T> = {
  data?: T
  errors?: Array<{[key: string]: unknown; message: string}>
}

export type ApiErrorType = 'graphql' | 'graphql-invalid-id' | 'http' | 'network'

/** Structured error thrown by graphqlRequest — carries the HTTP status code when applicable. */
export class ApiError extends Error {
  /** The GraphQL query string that triggered the error. */
  query?: string
  /** The variables passed with the query (secrets are redacted before logging). */
  variables?: Record<string, unknown>

  constructor(
    message: string,
    public readonly type: ApiErrorType,
    public readonly statusCode?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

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
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const {maxRequests, windowMs} = options
  const baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS
  const maxRetries = options.maxRetries ?? MAX_RETRIES
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? defaultSleep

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

      if (requestTimes.length >= maxRequests) {
        const waitMs = windowMs - (now() - requestTimes[0])

        if (waitMs > 0) {
          onWait?.(waitMs)
          await sleep(waitMs)
        }

        prune()
      }

      requestTimes.push(now())
    },
  }
}

/** GraphQL error messages from the Amplience API that indicate an authentication failure. */
const GRAPHQL_AUTH_ERRORS = new Set(['Forbidden resource', 'Unauthorized'])
const GRAPHQL_MISSING_PERMISSION_PREFIX = 'Missing permission'
const GRAPHQL_INVALID_ID_PREFIX = 'Invalid node ID'

/**
 * Process-wide rate limiter shared by every GraphQL request the CLI makes, so
 * the tool as a whole never exceeds the API's limit of 60 requests per minute.
 */
const limiter = createRateLimiter({maxRequests: MAX_REQUESTS_PER_WINDOW, windowMs: RATE_WINDOW_MS})

/** A pause `graphqlRequest` is about to take, either proactively or reacting to a 429. */
export type RateLimitWait = {
  /** Zero-based retry attempt, present only when reacting to a 429 (absent for proactive throttling). */
  attempt?: number
  waitMs: number
}

export type RateLimitListener = (wait: RateLimitWait) => void

let rateLimitListener: RateLimitListener = () => {}

/**
 * Subscribe to rate-limit waits fired by every `graphqlRequest` call, e.g. to
 * surface a countdown while one is in progress. Returns the previous listener
 * so a caller can restore it once it's done observing (supports nesting).
 * `graphqlRequest` has no notion of how — or whether — this is displayed.
 */
export function setRateLimitListener(listener: RateLimitListener): RateLimitListener {
  const previous = rateLimitListener
  rateLimitListener = listener
  return previous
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

/**
 * Send a GraphQL query to the Amplience API on behalf of the holder of the given
 * personal access token. `action` is used to build human-readable error messages
 * (e.g. `Failed to fetch hubs: ...`). Optional `variables` are passed alongside
 * the query.
 */
export async function graphqlRequest<T>(
  token: string,
  query: string,
  action: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  // Issue the request, proactively throttling beforehand so we stay within the
  // rate limit. If the API still responds with 429, back off and retry.
  const performRequest = async (): Promise<Response> => {
    await limiter.throttle((waitMs) => rateLimitListener({waitMs}))

    try {
      return await fetch(GRAPHQL_ENDPOINT, {
        body: JSON.stringify({query, variables}),
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      const err = new ApiError(`Failed to reach the Amplience API: ${reason}`, 'network')
      err.query = query
      err.variables = variables
      throw err
    }
  }

  let response: Response
  for (let attempt = 0; ; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    response = await performRequest()

    if (response.status !== TOO_MANY_REQUESTS) {
      break
    }

    // eslint-disable-next-line no-await-in-loop
    if (!(await limiter.handleRateLimited(attempt, (waitMs) => rateLimitListener({attempt, waitMs})))) {
      break
    }
  }

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`
    try {
      const body = (await response.json()) as GraphQlResponse<unknown>
      if (body.errors && body.errors.length > 0) {
        detail = `${detail}: ${body.errors.map((e) => e.message).join(', ')}`
      }
    } catch {
      // Body wasn't parseable JSON — keep the HTTP status detail
    }

    const httpErr = new ApiError(`Failed to ${action}: ${detail}`, 'http', response.status)
    httpErr.query = query
    httpErr.variables = variables
    throw httpErr
  }

  const payload = (await response.json()) as GraphQlResponse<T>

  if (payload.errors && payload.errors.length > 0) {
    const isAuthError = payload.errors.some(
      (e) => GRAPHQL_AUTH_ERRORS.has(e.message) || e.message.startsWith(GRAPHQL_MISSING_PERMISSION_PREFIX),
    )
    const isInvalidId = payload.errors.some((e) => e.message.startsWith(GRAPHQL_INVALID_ID_PREFIX))
    const gqlErr = new ApiError(
      `Failed to ${action}: ${payload.errors.map((graphQlError) => graphQlError.message).join(', ')}`,
      isAuthError ? 'graphql' : isInvalidId ? 'graphql-invalid-id' : 'graphql',
      isAuthError ? 403 : undefined,
    )
    gqlErr.query = query
    gqlErr.variables = variables
    throw gqlErr
  }

  return payload.data as T
}
