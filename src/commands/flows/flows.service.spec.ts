import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../types/flows.js'

import {
  createContentFlow,
  fetchAllContentFlows,
  fetchContentFlow,
  fetchContentFlows,
  setContentFlowStatus,
  updateContentFlow,
} from './flows.service.js'

function stubFetch(...responses: object[]): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn()
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce({
      json: async () => response,
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestVariables(fetchMock: ReturnType<typeof vi.fn>, callIndex = 0): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[callIndex] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
  return variables
}

const baseFlow: Flow = {
  createdDate: '2024-01-01T00:00:00Z',
  description: 'A test flow',
  flow: '{}',
  id: 'flow-1',
  label: 'My Flow',
  lastRunDate: null,
  status: 'ACTIVE',
  updatedDate: '2024-01-02T00:00:00Z',
}

function makePageResponse(
  flows: Flow[],
  pageInfo: {endCursor?: null | string; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: null | string},
) {
  return {
    data: {
      node: {
        contentFlows: {
          edges: flows.map((node) => ({node})),
          pageInfo: {
            endCursor: null,
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            ...pageInfo,
          },
        },
      },
    },
  }
}

describe('flows service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchContentFlow', () => {
    it('returns the flow when the node exists', async () => {
      stubFetch({data: {node: baseFlow}})

      const result = await fetchContentFlow('token', 'flow-1')

      expect(result).to.deep.equal(baseFlow)
    })

    it('includes the hub the flow belongs to', async () => {
      stubFetch({data: {node: {...baseFlow, cmsHub: {id: 'hub-1'}}}})

      const result = await fetchContentFlow('token', 'flow-1')

      expect(result?.cmsHub).to.deep.equal({id: 'hub-1'})
    })

    it('returns undefined when node is null', async () => {
      stubFetch({data: {node: null}})

      const result = await fetchContentFlow('token', 'flow-1')

      expect(result).to.equal(undefined)
    })

    it('returns undefined when node has no id', async () => {
      stubFetch({data: {node: {}}})

      const result = await fetchContentFlow('token', 'flow-1')

      expect(result).to.equal(undefined)
    })

    it('returns undefined for an invalid node id error matching the requested id', async () => {
      stubFetch({errors: [{message: 'Invalid node ID "flow-bad"'}]})

      const result = await fetchContentFlow('token', 'flow-bad')

      expect(result).to.equal(undefined)
    })

    it('rethrows a graphql-invalid-id error when the message does not include the requested id', async () => {
      stubFetch({errors: [{message: 'Invalid node ID "other-id"'}]})

      await expect(fetchContentFlow('token', 'flow-1')).rejects.toThrow()
    })

    it('rethrows non-invalid-id graphql errors', async () => {
      stubFetch({errors: [{message: 'Some other graphql error'}]})

      await expect(fetchContentFlow('token', 'flow-1')).rejects.toThrow()
    })

    it('passes the id as a variable', async () => {
      const fetchMock = stubFetch({data: {node: baseFlow}})

      await fetchContentFlow('token', 'flow-1')

      expect(requestVariables(fetchMock)).to.include({id: 'flow-1'})
    })
  })

  describe('fetchContentFlows', () => {
    it('returns flows and pageInfo from the response', async () => {
      stubFetch(makePageResponse([baseFlow], {hasNextPage: false}))

      const result = await fetchContentFlows('token', 'hub-1')

      expect(result.flows).to.deep.equal([baseFlow])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty flows and default pageInfo when the connection is missing', async () => {
      stubFetch({data: {node: {contentFlows: null}}})

      const result = await fetchContentFlows('token', 'hub-1')

      expect(result.flows).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the hubId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchContentFlows('token', 'hub-1', {after: 'cursor-a', first: 10})

      expect(requestVariables(fetchMock)).to.deep.equal({
        after: 'cursor-a',
        before: null,
        first: 10,
        hubId: 'hub-1',
        last: null,
      })
    })

    it('sends null for omitted pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchContentFlows('token', 'hub-1')

      expect(requestVariables(fetchMock)).to.deep.equal({
        after: null,
        before: null,
        first: null,
        hubId: 'hub-1',
        last: null,
      })
    })

    it('skips edges with no node', async () => {
      stubFetch({
        data: {
          node: {
            contentFlows: {
              edges: [{node: baseFlow}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchContentFlows('token', 'hub-1')

      expect(result.flows).to.deep.equal([baseFlow])
    })
  })

  describe('createContentFlow', () => {
    it('returns the created flow', async () => {
      stubFetch({data: {createContentFlow: {description: 'A test flow', id: 'flow-1', label: 'My Flow'}}})

      const result = await createContentFlow('token', {
        cmsHubId: 'hub-1',
        description: 'A test flow',
        flow: '{}',
        label: 'My Flow',
      })

      expect(result).to.deep.equal({description: 'A test flow', id: 'flow-1', label: 'My Flow'})
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {createContentFlow: {id: 'flow-1'}}})

      await createContentFlow('token', {
        cmsHubId: 'hub-1',
        description: 'A test flow',
        flow: '{"steps":[]}',
        label: 'My Flow',
      })

      expect(requestVariables(fetchMock)).to.deep.equal({
        cmsHubId: 'hub-1',
        description: 'A test flow',
        flow: '{"steps":[]}',
        label: 'My Flow',
      })
    })
  })

  describe('updateContentFlow', () => {
    it('returns the updated flow', async () => {
      stubFetch({data: {updateContentFlow: {description: 'Updated', id: 'flow-1', label: 'Updated Flow'}}})

      const result = await updateContentFlow('token', {description: 'Updated', id: 'flow-1', label: 'Updated Flow'})

      expect(result).to.deep.equal({description: 'Updated', id: 'flow-1', label: 'Updated Flow'})
    })

    it('includes all provided optional fields in the variables', async () => {
      const fetchMock = stubFetch({data: {updateContentFlow: {id: 'flow-1'}}})

      await updateContentFlow('token', {description: 'New desc', flow: '{}', id: 'flow-1', label: 'New label'})

      expect(requestVariables(fetchMock)).to.deep.equal({
        description: 'New desc',
        flow: '{}',
        id: 'flow-1',
        label: 'New label',
      })
    })

    it('only includes provided optional fields in the variables', async () => {
      const fetchMock = stubFetch({data: {updateContentFlow: {id: 'flow-1', label: 'Updated'}}})

      await updateContentFlow('token', {id: 'flow-1', label: 'Updated'})

      expect(requestVariables(fetchMock)).to.deep.equal({id: 'flow-1', label: 'Updated'})
    })

    it('sends only the id when no optional fields are provided', async () => {
      const fetchMock = stubFetch({data: {updateContentFlow: {id: 'flow-1'}}})

      await updateContentFlow('token', {id: 'flow-1'})

      expect(requestVariables(fetchMock)).to.deep.equal({id: 'flow-1'})
    })
  })

  describe('setContentFlowStatus', () => {
    it('returns true when the mutation succeeds', async () => {
      stubFetch({data: {setContentFlowStatus: true}})

      const result = await setContentFlowStatus('token', 'flow-1', 'ENABLED')

      expect(result).toBe(true)
    })

    it('sends the id and status as the mutation input', async () => {
      const fetchMock = stubFetch({data: {setContentFlowStatus: true}})

      await setContentFlowStatus('token', 'flow-1', 'DISABLED')

      expect(requestVariables(fetchMock)).to.deep.equal({input: {id: 'flow-1', status: 'DISABLED'}})
    })

    it('returns false when the mutation reports no result', async () => {
      stubFetch({data: {}})

      const result = await setContentFlowStatus('token', 'flow-1', 'ENABLED')

      expect(result).toBe(false)
    })
  })

  describe('fetchAllContentFlows', () => {
    it('returns all flows from a single page', async () => {
      stubFetch(makePageResponse([baseFlow], {hasNextPage: false}))

      const result = await fetchAllContentFlows('token', 'hub-1')

      expect(result).to.deep.equal([baseFlow])
    })

    it('paginates through multiple pages until hasNextPage is false', async () => {
      const flow2: Flow = {...baseFlow, id: 'flow-2', label: 'Second Flow'}

      stubFetch(
        makePageResponse([baseFlow], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([flow2], {endCursor: null, hasNextPage: false}),
      )

      const result = await fetchAllContentFlows('token', 'hub-1')

      expect(result).to.deep.equal([baseFlow, flow2])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      // Guard against an infinite loop if the API is inconsistent.
      stubFetch(makePageResponse([baseFlow], {endCursor: null, hasNextPage: true}))

      const result = await fetchAllContentFlows('token', 'hub-1')

      expect(result).to.deep.equal([baseFlow])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const flow2: Flow = {...baseFlow, id: 'flow-2'}

      const fetchMock = stubFetch(
        makePageResponse([baseFlow], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([flow2], {endCursor: null, hasNextPage: false}),
      )

      await fetchAllContentFlows('token', 'hub-1')

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {variables} = JSON.parse(secondInit.body) as {variables: {after: string}}
      expect(variables.after).toBe('cursor-1')
    })
  })
})
