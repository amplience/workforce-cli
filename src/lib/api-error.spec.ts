import {describe, expect, it} from 'vitest'

import {getApiErrorMessage} from './api-error.js'
import {ApiError} from './graphql.js'

describe('getApiErrorMessage', () => {
  it('returns null for non-Error values', () => {
    expect(getApiErrorMessage('string')).toBeNull()
    expect(getApiErrorMessage(null)).toBeNull()
    expect(getApiErrorMessage(42)).toBeNull()
  })

  it('returns null for a plain Error (not ApiError)', () => {
    expect(getApiErrorMessage(new Error('something went wrong'))).toBeNull()
  })

  it('returns a network message for type "network"', () => {
    const error = new ApiError('Failed to reach the Amplience API: ECONNREFUSED', 'network')
    expect(getApiErrorMessage(error)).toBe(
      'Could not reach the Amplience API. Check your internet connection and try again.',
    )
  })

  it('returns a rate-limit message for statusCode 429', () => {
    const error = new ApiError('Failed to fetch flows: 429 Too Many Requests', 'http', 429)
    expect(getApiErrorMessage(error)).toBe('Too many requests. Wait a moment and try again.')
  })

  it('returns an auth message for statusCode 401', () => {
    const error = new ApiError('Failed to fetch flows: 401 Unauthorized', 'http', 401)
    expect(getApiErrorMessage(error)).toBe('Authentication failed. Check your credentials with "workforce whoami".')
  })

  it('returns an auth message for statusCode 403', () => {
    const error = new ApiError('Failed to fetch flows: Forbidden resource', 'graphql', 403)
    expect(getApiErrorMessage(error)).toBe('Authentication failed. Check your credentials with "workforce whoami".')
  })

  it('returns the raw error message for other ApiErrors', () => {
    const error = new ApiError('Failed to fetch flows: Some unexpected server error', 'graphql')
    expect(getApiErrorMessage(error)).toBe('Failed to fetch flows: Some unexpected server error')
  })

  it('returns the raw error message for graphql-invalid-id errors (hub check handled by caller)', () => {
    const error = new ApiError('Failed to fetch flow: Invalid node ID "abc123"', 'graphql-invalid-id')
    expect(getApiErrorMessage(error)).toBe('Failed to fetch flow: Invalid node ID "abc123"')
  })
})
