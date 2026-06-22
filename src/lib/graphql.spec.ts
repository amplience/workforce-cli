import {afterEach, describe, expect, it, vi} from 'vitest'

import {graphqlRequest} from './graphql.js'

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
  })

  it('throws with the GraphQL error messages', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Invalid token'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await expect(graphqlRequest('token', 'query', 'fetch hubs')).rejects.toThrow('Failed to fetch hubs: Invalid token')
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

  it('returns data when the errors array is present but empty', async () => {
    mockFetch({
      json: async () => ({data: {ok: true}, errors: []}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    expect(await graphqlRequest('token', 'query', 'fetch hubs')).toEqual({ok: true})
  })
})
