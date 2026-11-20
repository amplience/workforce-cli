import {afterEach, describe, expect, it, vi} from 'vitest'

import {fetchContentFlowRuns} from './list.service.js'

function mockFetch(response: Partial<Response> & {json: () => Promise<unknown>}): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

  function lastRequest(): {query: string; variables: Record<string, unknown>} {
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    return JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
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
    expect(variables).to.deep.equal({
      after: 'cursor',
      before: null,
      filter: null,
      first: 5,
      hubId: 'hub-123',
      last: null,
    })
  })

  it('passes a status filter to the request', async () => {
    mockFetch({
      json: async () => ({data: {node: {contentFlowRuns: {edges: [], pageInfo: null}}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await fetchContentFlowRuns('token', 'hub-123', {}, {statuses: ['FAILED', 'ABORTED']})

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
    expect(query).to.contain('$filter: ContentFlowRunFilterInput')
    expect(variables.filter).to.deep.equal({statuses: ['FAILED', 'ABORTED']})
  })

  it('sends no filter when the statuses list is empty', async () => {
    mockFetch({
      json: async () => ({data: {node: {contentFlowRuns: {edges: [], pageInfo: null}}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })

    await fetchContentFlowRuns('token', 'hub-123', {}, {statuses: []})

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables.filter).to.equal(null)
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

  describe('with a flow id', () => {
    const emptyPageInfo = {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null}

    it('queries the runs of the flow instead of the hub', async () => {
      mockFetch({
        json: async () => ({
          data: {
            node: {
              runs: {
                edges: [{node: {id: 'run-1', status: 'FAILED'}}],
                pageInfo: {...emptyPageInfo, endCursor: 'c1', hasNextPage: true},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      })

      const page = await fetchContentFlowRuns(
        'token',
        'hub-123',
        {after: 'cursor', first: 5},
        {flowId: 'flow-1', statuses: ['FAILED']},
      )

      const {query, variables} = lastRequest()
      expect(query).to.contain('node(id: $flowId)')
      expect(query).to.contain('... on ContentFlow')
      expect(variables).to.deep.equal({
        after: 'cursor',
        before: null,
        filter: {statuses: ['FAILED']},
        first: 5,
        flowId: 'flow-1',
        last: null,
      })
      expect(page.runs.map((run) => run.id)).to.deep.equal(['run-1'])
      expect(page.pageInfo.endCursor).to.equal('c1')
    })

    it('returns an empty page when the flow has no runs', async () => {
      mockFetch({
        json: async () => ({data: {node: {runs: {edges: [], pageInfo: emptyPageInfo}}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      })

      const page = await fetchContentFlowRuns('token', 'hub-123', {}, {flowId: 'flow-1'})

      expect(page.runs).to.deep.equal([])
    })

    it('reports an unknown flow when the node is null', async () => {
      mockFetch({json: async () => ({data: {node: null}}), ok: true, status: 200, statusText: 'OK'})

      await expect(fetchContentFlowRuns('token', 'hub-123', {}, {flowId: 'flow-1'})).rejects.toThrow(
        'No flow found with id "flow-1"',
      )
    })

    it('reports an unknown flow when the node is not a flow', async () => {
      mockFetch({json: async () => ({data: {node: {}}}), ok: true, status: 200, statusText: 'OK'})

      await expect(fetchContentFlowRuns('token', 'hub-123', {}, {flowId: 'flow-1'})).rejects.toThrow(
        'No flow found with id "flow-1"',
      )
    })

    it('reports an unknown flow when the API rejects the id', async () => {
      mockFetch({
        json: async () => ({errors: [{message: 'Invalid node ID "flow-1"'}]}),
        ok: true,
        status: 200,
        statusText: 'OK',
      })

      await expect(fetchContentFlowRuns('token', 'hub-123', {}, {flowId: 'flow-1'})).rejects.toThrow(
        'No flow found with id "flow-1"',
      )
    })

    it('rethrows other API errors', async () => {
      mockFetch({json: async () => ({}), ok: false, status: 500, statusText: 'Server Error'})

      await expect(fetchContentFlowRuns('token', 'hub-123', {}, {flowId: 'flow-1'})).rejects.toThrow(
        'Failed to fetch flow runs: 500 Server Error',
      )
    })
  })

  describe('requested fields', () => {
    const fields = [
      'flow {\n              id\n            }',
      'cmsHub {\n              id\n            }',
      'organization {\n              id\n            }',
      '... on User {\n                id\n                __typename',
      '... on WebhookListener {\n                id\n                __typename',
    ]

    it.each([
      ['hub', undefined],
      ['flow', {flowId: 'flow-1'}],
    ])('requests the flow, hub, organization and invoker fields from the %s query', async (_name, filter) => {
      mockFetch({
        json: async () => ({data: {node: {contentFlowRuns: {edges: []}, runs: {edges: []}}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      })

      await fetchContentFlowRuns('token', 'hub-123', {}, filter)

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {query} = JSON.parse(init.body) as {query: string}
      for (const field of fields) {
        expect(query).to.contain(field)
      }
    })
  })
})
