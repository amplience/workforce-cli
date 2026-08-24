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

/**
 * Maps a structured ApiError (thrown by graphql.ts) to a user-friendly string.
 *
 * Returns a friendly message when the error is a known API error, or `null`
 * when it is not (so callers can fall back to default handling).
 */
export function getApiErrorMessage(error: unknown): null | string {
  if (!(error instanceof ApiError)) return null

  if (error.type === 'network') {
    return 'Could not reach the Amplience API. Check your internet connection and try again.'
  }

  if (error.statusCode === 429) {
    return 'Too many requests. Wait a moment and try again.'
  }

  if (error.statusCode === 401 || error.statusCode === 403) {
    return 'Authentication failed. Check your credentials with "workforce whoami".'
  }

  return error.message
}
