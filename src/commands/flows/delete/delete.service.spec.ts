import {afterEach, describe, expect, it, vi} from 'vitest'

import {disableAndDeleteContentFlow} from './delete.service.js'

type GraphqlBody = {query: string; variables: Record<string, unknown>}

function stubFetch(responses: {
  delete?: unknown
  deleteError?: boolean
  setStatus?: boolean
}): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as GraphqlBody
    if (query.includes('setContentFlowStatus')) {
      return {
        json: async () => ({data: {setContentFlowStatus: responses.setStatus ?? true}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (responses.deleteError) {
      return {json: async () => ({errors: [{message: 'Delete failed'}]}), ok: true, status: 200, statusText: 'OK'}
    }

    return {
      json: async () => ({data: {deleteContentFlow: responses.delete ?? true}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sentRequests(fetchMock: ReturnType<typeof vi.fn>): GraphqlBody[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body) as GraphqlBody)
}

describe('disableAndDeleteContentFlow', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('disables an enabled flow before deleting it', async () => {
    const fetchMock = stubFetch({})

    const result = await disableAndDeleteContentFlow('token', {id: 'flow-1', status: 'ENABLED'})

    expect(result).toEqual({deleted: true, disabled: true})
    const requests = sentRequests(fetchMock)
    expect(requests).toHaveLength(2)
    expect(requests[0].query).to.contain('setContentFlowStatus')
    expect(requests[0].variables).toEqual({input: {id: 'flow-1', status: 'DISABLED'}})
    expect(requests[1].query).to.contain('deleteContentFlow')
    expect(requests[1].variables).toEqual({id: 'flow-1'})
  })

  it.each(['DISABLED', 'QUARANTINED', undefined])('deletes a %s flow without changing its status', async (status) => {
    const fetchMock = stubFetch({})

    const result = await disableAndDeleteContentFlow('token', {id: 'flow-1', status})

    expect(result).toEqual({deleted: true, disabled: false})
    const requests = sentRequests(fetchMock)
    expect(requests).toHaveLength(1)
    expect(requests[0].query).to.contain('deleteContentFlow')
  })

  it('does not delete when disabling reports failure', async () => {
    const fetchMock = stubFetch({setStatus: false})

    const result = await disableAndDeleteContentFlow('token', {id: 'flow-1', status: 'ENABLED'})

    expect(result).toEqual({deleted: false, disabled: false})
    const requests = sentRequests(fetchMock)
    expect(requests).toHaveLength(1)
    expect(requests[0].query).to.contain('setContentFlowStatus')
  })

  it('leaves the flow disabled when the delete reports failure', async () => {
    const fetchMock = stubFetch({delete: false})

    const result = await disableAndDeleteContentFlow('token', {id: 'flow-1', status: 'ENABLED'})

    expect(result).toEqual({deleted: false, disabled: true})
    expect(sentRequests(fetchMock)).toHaveLength(2)
  })

  it('propagates a delete error without restoring the status', async () => {
    const fetchMock = stubFetch({deleteError: true})

    await expect(disableAndDeleteContentFlow('token', {id: 'flow-1', status: 'ENABLED'})).rejects.toThrow()

    expect(sentRequests(fetchMock)).toHaveLength(2)
  })
})
