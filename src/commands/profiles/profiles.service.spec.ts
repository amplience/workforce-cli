import {afterEach, describe, expect, it, vi} from 'vitest'

import {fetchHubs} from './profiles.service.js'

function mockFetch(response: Partial<Response> & {json: () => Promise<unknown>}): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

describe('fetchHubs', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('flattens cmsHubs across organizations and sorts by name', async () => {
    mockFetch({
      json: async () => ({
        data: {
          viewer: {
            organizations: {
              edges: [
                {node: {cmsHubs: [{id: 'b', name: 'Beta'}], id: 'org-1', name: 'Org 1'}},
                {node: {cmsHubs: [{id: 'a', name: 'Alpha'}], id: 'org-2', name: 'Org 2'}},
              ],
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    const hubs = await fetchHubs('token')
    expect(hubs).to.deep.equal([
      {id: 'a', name: 'Alpha'},
      {id: 'b', name: 'Beta'},
    ])
  })

  it('returns an empty list when there are no organizations', async () => {
    mockFetch({
      json: async () => ({data: {viewer: {organizations: {edges: []}}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    expect(await fetchHubs('token')).to.deep.equal([])
  })

  it('throws when the response is not ok', async () => {
    mockFetch({
      json: async () => ({}),
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    })

    await expect(fetchHubs('token')).rejects.toThrow('Failed to fetch hubs: 401 Unauthorized')
  })

  it('throws when the response contains GraphQL errors', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Invalid token'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await expect(fetchHubs('token')).rejects.toThrow('Failed to fetch hubs: Invalid token')
  })
})
