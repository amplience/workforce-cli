import {afterEach, describe, expect, it, vi} from 'vitest'

import {ApiError, createRateLimiter, describeRateLimitWait, graphqlRequest, setRateLimitListener} from './graphql.js'

const ENDPOINT = 'https://api.amplience.net/graphql'

/**
 * Stub the global fetch so it resolves with the given response.
 */
function mockFetch(response: Partial<Response> & {json: () => Promise<unknown>}): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('graphqlRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    setRateLimitListener(() => {})
  })

  it('posts the query, variables, auth header to the endpoint and returns data on success', async () => {
    const fetchMock = mockFetch({
      json: async () => ({data: {viewer: {id: 'me'}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    const data = await graphqlRequest('my-token', 'query Q { x }', 'fetch x', {limit: 5})

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(ENDPOINT)
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({
      authorization: 'Bearer my-token',
      'content-type': 'application/json',
    })
    expect(JSON.parse(options.body as string)).toEqual({query: 'query Q { x }', variables: {limit: 5}})
    expect(data).toEqual({viewer: {id: 'me'}})
  })

  it('omits variables from the body when none are provided', async () => {
    const fetchMock = mockFetch({
      json: async () => ({data: {}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await graphqlRequest('token', 'query Q { x }', 'fetch x')

    const {body} = fetchMock.mock.calls[0][1]
    expect(JSON.parse(body as string)).toEqual({query: 'query Q { x }'})
  })

  it('throws a friendly error when the network request fails', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(graphqlRequest('token', 'query', 'fetch viewer')).rejects.toThrow(
      'Failed to reach the Amplience API: ECONNREFUSED',
    )
    await expect(graphqlRequest('token', 'query', 'fetch viewer')).rejects.toMatchObject(
      expect.objectContaining({statusCode: undefined, type: 'network'}),
    )
  })

  it('stringifies non-Error rejection reasons', async () => {
    const fetchMock = vi.fn().mockRejectedValue('boom')
    vi.stubGlobal('fetch', fetchMock)

    await expect(graphqlRequest('token', 'query', 'fetch viewer')).rejects.toThrow(
      'Failed to reach the Amplience API: boom',
    )
  })

  it('throws with status text when the response is not ok', async () => {
    mockFetch({
      json: async () => ({}),
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    })

    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toThrow(
      'Failed to fetch hubs: 401 Unauthorized',
    )
    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toMatchObject(
      expect.objectContaining({statusCode: 401, type: 'http'}),
    )
  })

  it('appends GraphQL error messages to the HTTP error when the body contains errors', async () => {
    mockFetch({
      json: async () => ({
        errors: [
          {
            message:
              'Variable "$input" got invalid value "" at "input.locale"; Value "" does not exist in "ContentGenerationBrandVoiceLocale" enum.',
          },
        ],
      }),
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    })

    await expect(graphqlRequest('token', 'query', 'create brand')).rejects.toThrow(
      'Failed to create brand: 500 Internal Server Error: Variable "$input" got invalid value "" at "input.locale"; Value "" does not exist in "ContentGenerationBrandVoiceLocale" enum.',
    )
    await expect(graphqlRequest('token', 'query', 'create brand')).rejects.toMatchObject(
      expect.objectContaining({statusCode: 500, type: 'http'}),
    )
  })

  it('falls back to HTTP status when the response body is not JSON', async () => {
    mockFetch({
      json() {
        throw new SyntaxError('Unexpected token')
      },
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
    })

    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toThrow(
      'Failed to fetch hubs: 503 Service Unavailable',
    )
    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toMatchObject(
      expect.objectContaining({statusCode: 503, type: 'http'}),
    )
  })

  it('throws with the GraphQL error messages', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Invalid token'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toThrow('Failed to fetch hubs: Invalid token')
    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toMatchObject(
      expect.objectContaining({statusCode: undefined, type: 'graphql'}),
    )
  })

  it('classifies "Forbidden resource" as a graphql auth error with statusCode 403', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Forbidden resource'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
    const error = (await graphqlRequest('token', 'query', 'fetch hubs').catch((error_) => error_)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.type).toBe('graphql')
    expect(error.statusCode).toBe(403)
  })

  it('classifies "Missing permission" as a graphql auth error with statusCode 403', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Missing permission read on Hub abc123'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
    const error = (await graphqlRequest('token', 'query', 'fetch flows').catch((error_) => error_)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.type).toBe('graphql')
    expect(error.statusCode).toBe(403)
  })

  it('classifies "Invalid node ID" as graphql-invalid-id with no statusCode', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Invalid node ID "abc123"'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
    const error = (await graphqlRequest('token', 'query', 'fetch flow').catch((error_) => error_)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.type).toBe('graphql-invalid-id')
    expect(error.statusCode).toBeUndefined()
  })

  it('joins multiple GraphQL error messages with commas', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'First problem'}, {message: 'Second problem'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toThrow(
      'Failed to fetch hubs: First problem, Second problem',
    )
  })

  it('attaches query and variables to a thrown ApiError', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Missing permission read on Hub abc123'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
    const gqlQuery = 'query FetchFlows($hubId: ID!) { flows(hubId: $hubId) { id } }'
    const vars = {hubId: 'hub-abc'}
    const error = (await graphqlRequest('token', gqlQuery, 'fetch flows', vars).catch((error_) => error_)) as ApiError
    expect(error.query).toBe(gqlQuery)
    expect(error.variables).toEqual(vars)
  })

  it('returns data when the errors array is present but empty', async () => {
    mockFetch({
      json: async () => ({data: {ok: true}, errors: []}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    expect(await graphqlRequest('token', 'query', 'fetch hubs')).toEqual({ok: true})
  })

  it('retries after a 429 response and succeeds', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({json: async () => ({}), ok: false, status: 429, statusText: 'Too Many Requests'})
      .mockResolvedValueOnce({json: async () => ({data: {ok: true}}), ok: true, status: 200, statusText: 'OK'})
    vi.stubGlobal('fetch', fetchMock)

    const promise = graphqlRequest('token', 'query', 'fetch hubs')
    // Advance past the backoff so the retry can fire.
    await vi.advanceTimersByTimeAsync(1000)

    expect(await promise).toEqual({ok: true})
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('notifies the rate-limit listener while backing off from a 429', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({json: async () => ({}), ok: false, status: 429, statusText: 'Too Many Requests'})
      .mockResolvedValueOnce({json: async () => ({data: {ok: true}}), ok: true, status: 200, statusText: 'OK'})
    vi.stubGlobal('fetch', fetchMock)

    const listener = vi.fn()
    setRateLimitListener(listener)

    const promise = graphqlRequest('token', 'query', 'fetch hubs')
    await vi.advanceTimersByTimeAsync(1000)
    await promise

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({attempt: 0, waitMs: 1000})
  })

  describe('describeRateLimitWait', () => {
    it('describes a proactive throttle wait', () => {
      const message = describeRateLimitWait({waitMs: 5000})

      expect(message(5)).toBe('Rate limit reached — resuming in 5s...')
    })

    it('describes a 429 retry wait with the attempt number', () => {
      const message = describeRateLimitWait({attempt: 1, waitMs: 2000})

      expect(message(2)).toBe('Rate limited by the API — retrying in 2s (attempt 2/5)...')
    })
  })

  describe('createRateLimiter', () => {
    it('does not delay while under the limit', async () => {
      const sleep = vi.fn(async () => {})
      const onWait = vi.fn()
      const limiter = createRateLimiter({maxRequests: 3, now: () => 0, sleep, windowMs: 1000})

      await limiter.throttle(onWait)
      await limiter.throttle(onWait)
      await limiter.throttle(onWait)

      expect(sleep).not.toHaveBeenCalled()
      expect(onWait).not.toHaveBeenCalled()
    })

    it('waits for the window to free up before exceeding the limit', async () => {
      // Requests are instant, so time only advances when the limiter sleeps.
      let clock = 0
      const sleep = vi.fn(async (ms: number) => {
        clock += ms
      })
      const onWait = vi.fn()
      const limiter = createRateLimiter({maxRequests: 2, now: () => clock, sleep, windowMs: 1000})

      await limiter.throttle(onWait) // [0]
      await limiter.throttle(onWait) // [0, 0]
      await limiter.throttle(onWait) // limit hit -> wait out the full window

      expect(sleep).toHaveBeenCalledTimes(1)
      expect(sleep).toHaveBeenCalledWith(1000)
      expect(onWait).toHaveBeenCalledTimes(1)
      expect(onWait).toHaveBeenCalledWith(1000)
    })

    it('backs off exponentially after a 429 until the retry budget is spent', async () => {
      const delays: number[] = []
      const sleep = vi.fn(async (ms: number) => {
        delays.push(ms)
      })
      const onWait = vi.fn()
      const limiter = createRateLimiter({baseBackoffMs: 100, maxRequests: 60, maxRetries: 3, sleep, windowMs: 60_000})

      expect(await limiter.handleRateLimited(0, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(1, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(2, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(3, onWait)).toBe(false)

      expect(delays).toEqual([100, 200, 400])
      expect(onWait.mock.calls).toEqual([[100], [200], [400]])
    })

    it('caps the 429 backoff at one window', async () => {
      const sleep = vi.fn(async () => {})
      const limiter = createRateLimiter({baseBackoffMs: 1000, maxRequests: 60, maxRetries: 10, sleep, windowMs: 3000})

      await limiter.handleRateLimited(5) // 1000 * 2 ** 5 = 32000, capped to 3000

      expect(sleep).toHaveBeenCalledWith(3000)
    })
  })
})
