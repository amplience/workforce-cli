import {afterEach, describe, expect, it, vi} from 'vitest'

import {fetchContentFlowRuns} from './list.service.js'

function mockFetch(response: Partial<Response> & {json: () => Promise<unknown>}): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

describe('fetchContentFlowRuns', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('maps edges to runs and returns page info', async () => {
    mockFetch({
      json: async () => ({
        data: {
          node: {
            contentFlowRuns: {
              edges: [
                {
                  node: {
                    attributes: [{key: 'priority', value: 'high'}],
                    createdDate: '2026-01-01T00:00:00.000Z',
                    id: 'run-1',
                    label: 'Launch campaign',
                    status: 'COMPLETED',
                    tags: ['campaign'],
                    updatedDate: '2026-01-02T00:00:00.000Z',
                  },
                },
              ],
              pageInfo: {endCursor: 'c2', hasNextPage: true, hasPreviousPage: false, startCursor: 'c1'},
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    const page = await fetchContentFlowRuns('token', 'hub-123')
    expect(page.runs).to.have.length(1)
    expect(page.runs[0].id).to.equal('run-1')
    expect(page.pageInfo).to.deep.equal({
      endCursor: 'c2',
      hasNextPage: true,
      hasPreviousPage: false,
      startCursor: 'c1',
    })
  })

  it('returns an empty page when there are no runs', async () => {
    mockFetch({
      json: async () => ({data: {node: {contentFlowRuns: {edges: [], pageInfo: null}}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    const page = await fetchContentFlowRuns('token', 'hub-123')
    expect(page.runs).to.deep.equal([])
    expect(page.pageInfo.hasNextPage).to.equal(false)
  })

  it('passes pagination variables to the request', async () => {
    mockFetch({
      json: async () => ({data: {node: {contentFlowRuns: {edges: [], pageInfo: null}}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await fetchContentFlowRuns('token', 'hub-123', {after: 'cursor', first: 5})

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({after: 'cursor', before: null, first: 5, hubId: 'hub-123', last: null})
  })

  it('throws when the response is not ok', async () => {
    mockFetch({
      json: async () => ({}),
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    })

    await expect(fetchContentFlowRuns('token', 'hub-123')).rejects.toThrow(
      'Failed to fetch flow runs: 401 Unauthorized',
    )
  })

  it('throws when the response contains GraphQL errors', async () => {
    mockFetch({
      json: async () => ({errors: [{message: 'Invalid hub'}]}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await expect(fetchContentFlowRuns('token', 'hub-123')).rejects.toThrow('Failed to fetch flow runs: Invalid hub')
  })
})
