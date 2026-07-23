import {ApiError} from './graphql.js'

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
