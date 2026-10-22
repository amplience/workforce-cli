import {afterEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun} from '../../../../types/flows.js'

import {fetchAllFlowRuns} from './export.service.js'

function run(id: string): FlowRun {
  return {
    attributes: [],
    createdDate: '2026-01-01T00:00:00.000Z',
    id,
    label: id,
    status: 'COMPLETED',
    tags: [],
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

type Page = {endCursor: null | string; hasNextPage: boolean; runs: FlowRun[]}

function mockPages(pages: Page[]): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn()
  for (const page of pages) {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({
        data: {
          node: {
            contentFlowRuns: {
              edges: page.runs.map((node) => ({node})),
              pageInfo: {
                endCursor: page.endCursor,
                hasNextPage: page.hasNextPage,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestVariables(fetchMock: ReturnType<typeof vi.fn>, call: number): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[call][1].body).variables
}

describe('fetchAllFlowRuns', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('follows cursors until there are no more pages', async () => {
    const fetchMock = mockPages([
      {endCursor: 'c1', hasNextPage: true, runs: [run('a'), run('b')]},
      {endCursor: 'c2', hasNextPage: true, runs: [run('c')]},
      {endCursor: 'c3', hasNextPage: false, runs: [run('d')]},
    ])

    const runs = await fetchAllFlowRuns('token', 'hub-1')

    expect(runs.map((r) => r.id)).to.deep.equal(['a', 'b', 'c', 'd'])
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(requestVariables(fetchMock, 0)).toMatchObject({after: null, first: 50, hubId: 'hub-1'})
    expect(requestVariables(fetchMock, 1)).toMatchObject({after: 'c1'})
    expect(requestVariables(fetchMock, 2)).toMatchObject({after: 'c2'})
  })

  it('returns an empty array when there are no runs', async () => {
    mockPages([{endCursor: null, hasNextPage: false, runs: []}])

    expect(await fetchAllFlowRuns('token', 'hub-1')).to.deep.equal([])
  })

  it('stops when the API reports another page but no end cursor', async () => {
    const fetchMock = mockPages([{endCursor: null, hasNextPage: true, runs: [run('a')]}])

    const runs = await fetchAllFlowRuns('token', 'hub-1')

    expect(runs).to.have.length(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('passes the filter on every page request', async () => {
    const fetchMock = mockPages([
      {endCursor: 'c1', hasNextPage: true, runs: [run('a')]},
      {endCursor: 'c2', hasNextPage: false, runs: [run('b')]},
    ])

    await fetchAllFlowRuns('token', 'hub-1', {statuses: ['FAILED']})

    expect(requestVariables(fetchMock, 0).filter).to.deep.equal({statuses: ['FAILED']})
    expect(requestVariables(fetchMock, 1).filter).to.deep.equal({statuses: ['FAILED']})
  })

  it('collects every page of a single flow\'s runs', async () => {
    const fetchMock = vi.fn()
    for (const [index, id] of ['a', 'b'].entries()) {
      fetchMock.mockResolvedValueOnce({
        json: async () => ({
          data: {
            node: {
              runs: {
                edges: [{node: run(id)}],
                pageInfo: {endCursor: `c${index}`, hasNextPage: index === 0, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      })
    }

    vi.stubGlobal('fetch', fetchMock)

    const runs = await fetchAllFlowRuns('token', 'hub-1', {flowId: 'flow-1'})

    expect(runs.map((r) => r.id)).to.deep.equal(['a', 'b'])
    expect(requestVariables(fetchMock, 0)).toMatchObject({after: null, flowId: 'flow-1'})
    expect(requestVariables(fetchMock, 1)).toMatchObject({after: 'c0', flowId: 'flow-1'})
  })
})
