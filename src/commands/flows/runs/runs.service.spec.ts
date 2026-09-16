import {afterEach, describe, expect, it, vi} from 'vitest'

import {
  CONTENT_FLOW_RUN_ACTIVE_STATUSES,
  CONTENT_FLOW_RUN_TERMINAL_STATUSES,
  fetchContentFlowRunEvents,
} from './runs.service.js'

function stubFetch(response: object): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => ({
    json: async () => response,
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('runs service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('status sets', () => {
    it('classifies QUEUED and RUNNING as active', () => {
      expect(CONTENT_FLOW_RUN_ACTIVE_STATUSES.has('QUEUED')).toBe(true)
      expect(CONTENT_FLOW_RUN_ACTIVE_STATUSES.has('RUNNING')).toBe(true)
    })

    it('classifies PAUSED, COMPLETE, ABORTED, EXPIRED and FAILED as terminal', () => {
      for (const status of ['PAUSED', 'COMPLETE', 'ABORTED', 'EXPIRED', 'FAILED'] as const) {
        expect(CONTENT_FLOW_RUN_TERMINAL_STATUSES.has(status)).toBe(true)
      }
    })

    it('has no overlap between active and terminal statuses', () => {
      for (const status of CONTENT_FLOW_RUN_ACTIVE_STATUSES) {
        expect(CONTENT_FLOW_RUN_TERMINAL_STATUSES.has(status)).toBe(false)
      }
    })
  })

  describe('fetchContentFlowRunEvents', () => {
    it('returns events sorted by sequence, oldest first', async () => {
      stubFetch({
        data: {
          node: {
            events: {
              edges: [
                {
                  node: {
                    __typename: 'ContentFlowRunActionInvokeEvent',
                    action: 'b',
                    createdDate: '',
                    eventId: 'e2',
                    sequence: 2,
                  },
                },
                {
                  node: {
                    __typename: 'ContentFlowRunActionInvokeEvent',
                    action: 'a',
                    createdDate: '',
                    eventId: 'e1',
                    sequence: 1,
                  },
                },
              ],
            },
          },
        },
      })

      const events = await fetchContentFlowRunEvents('token', 'run-1')

      expect(events.map((event) => event.eventId)).toEqual(['e1', 'e2'])
    })

    it('returns an empty array when the run node is missing', async () => {
      stubFetch({data: {node: null}})

      const events = await fetchContentFlowRunEvents('token', 'run-1')

      expect(events).toEqual([])
    })

    it('sends the run id and page size as variables', async () => {
      const fetchMock = stubFetch({data: {node: {events: {edges: []}}}})

      await fetchContentFlowRunEvents('token', 'run-1', 25)

      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
      expect(variables).to.deep.equal({first: 25, runId: 'run-1'})
    })
  })
})
