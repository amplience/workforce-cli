import {ApiError} from './api-error.js'
import {createRateLimiter, notifyRateLimitListener} from './rate-limiter.js'

const GRAPHQL_ENDPOINT = process.env.GRAPHQL_ENDPOINT ?? 'https://api.amplience.net/graphql'

/** Maximum number of GraphQL requests the CLI may issue within `RATE_WINDOW_MS`. */
const MAX_REQUESTS_PER_WINDOW = 60

/** Margin kept below the API's real limit to absorb clock skew between CLI and API windows. */
const RATE_LIMIT_SAFETY_MARGIN = 3

/** Requests allowed to fire at full speed before pacing kicks in. */
const BURST_REQUESTS = 30

/** Length of the rate-limit window in milliseconds (one minute). */
const RATE_WINDOW_MS = 60_000

/** HTTP status the API returns when the rate limit has been exceeded. */
const TOO_MANY_REQUESTS = 429

type GraphQlResponse<T> = {
  data?: T
  errors?: Array<{[key: string]: unknown; message: string}>
}

/** GraphQL error messages from the Amplience API that indicate an authentication failure. */
const GRAPHQL_AUTH_ERRORS = new Set(['Forbidden resource', 'Unauthorized'])
const GRAPHQL_MISSING_PERMISSION_PREFIX = 'Missing permission'
const GRAPHQL_INVALID_ID_PREFIX = 'Invalid node ID'

/**
 * Process-wide rate limiter shared by every GraphQL request the CLI makes, so
 * the tool as a whole never exceeds the API's limit of 60 requests per minute.
 * Bursts up to `BURST_REQUESTS` before pacing the remainder across the window,
 * so long-running commands (export/import) never stall waiting for a window
 * to roll over.
 */
const limiter = createRateLimiter({
  burstRequests: BURST_REQUESTS,
  maxRequests: MAX_REQUESTS_PER_WINDOW - RATE_LIMIT_SAFETY_MARGIN,
  windowMs: RATE_WINDOW_MS,
})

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
    // Proactive pacing converges to a steady sub-window cadence, so it never
    // warrants interrupting the spinner — only 429 backoff does.
    await limiter.throttle()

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
    if (!(await limiter.handleRateLimited(attempt, (waitMs) => notifyRateLimitListener({attempt, waitMs})))) {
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
