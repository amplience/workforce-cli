import {afterEach, describe, expect, it, vi} from 'vitest'

import {fetchFlowRunEvents} from './events.service.js'

function stubFetch(data: unknown): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue({
    json: async () => ({data}),
    ok: true,
    status: 200,
    statusText: 'OK',
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function request(fetchMock: ReturnType<typeof vi.fn>): {query: string; variables: Record<string, unknown>} {
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  return JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
}

function edge(sequence: number, eventId = `e${sequence}`) {
  return {node: {__typename: 'ContentFlowRunActionInvokeEvent', createdDate: '', eventId, sequence}}
}

describe('fetchFlowRunEvents', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('makes no request when there are no runs', async () => {
    const fetchMock = stubFetch({})

    expect(await fetchFlowRunEvents('token', [])).toEqual(new Map())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests every run in one query with the page size as a variable', async () => {
    const fetchMock = stubFetch({run0: null, run1: null})

    await fetchFlowRunEvents('token', ['run-a', 'run-b'], {first: 3})

    const {query, variables} = request(fetchMock)
    expect(variables).toEqual({first: 3, runId0: 'run-a', runId1: 'run-b'})
    expect(query).toContain('$first: Int, $runId0: ID!, $runId1: ID!')
    expect(query).toContain('events(first: $first)')
    expect(query).toContain('run0: node(id: $runId0)')
    expect(query).toContain('run1: node(id: $runId1)')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requests the last events when asked to', async () => {
    const fetchMock = stubFetch({run0: null})

    await fetchFlowRunEvents('token', ['run-a'], {last: 5})

    const {query, variables} = request(fetchMock)
    expect(variables).toEqual({last: 5, runId0: 'run-a'})
    expect(query).toContain('$last: Int, $runId0: ID!')
    expect(query).toContain('events(last: $last)')
    expect(query).not.toContain('$first')
  })

  it("returns each run's events in sequence order, keyed by run id", async () => {
    stubFetch({
      run0: {events: {edges: [edge(2), edge(1)]}},
      run1: {events: {edges: [edge(1, 'only')]}},
    })

    const result = await fetchFlowRunEvents('token', ['run-a', 'run-b'])

    expect(result.get('run-a')?.map((event) => event.sequence)).toEqual([1, 2])
    expect(result.get('run-b')?.map((event) => event.eventId)).toEqual(['only'])
  })

  it('returns no events for a run that could not be resolved', async () => {
    stubFetch({run0: null, run1: {events: {edges: [{node: null}]}}})

    const result = await fetchFlowRunEvents('token', ['run-a', 'run-b'])

    expect(result.get('run-a')).toEqual([])
    expect(result.get('run-b')).toEqual([])
  })
})
