import {afterEach, describe, expect, it, vi} from 'vitest'

import {deleteCustomTemplate} from './delete.service.js'

function mockDeleteResponse(result: boolean): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        deleteContentGenerationBriefTemplate: result,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('deleteCustomTemplate', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('returns true when the mutation reports success', async () => {
    mockDeleteResponse(true)

    const result = await deleteCustomTemplate('token', 'tmpl-1')
    expect(result).to.equal(true)
  })

  it('returns false when the mutation reports the template was not deleted', async () => {
    mockDeleteResponse(false)

    const result = await deleteCustomTemplate('token', 'tmpl-1')
    expect(result).to.equal(false)
  })

  it('passes the id as a variable', async () => {
    mockDeleteResponse(true)

    await deleteCustomTemplate('token', 'tmpl-1')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'tmpl-1'})
  })

  it('throws an ApiError on a network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('Network failure')
      }),
    )

    await expect(deleteCustomTemplate('token', 'tmpl-1')).rejects.toThrow('Network failure')
  })

  it('throws an ApiError on a non-ok HTTP response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({}),
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      })),
    )

    await expect(deleteCustomTemplate('token', 'tmpl-1')).rejects.toThrow('500')
  })
})
