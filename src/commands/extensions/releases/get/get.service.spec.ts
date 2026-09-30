import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {fetchExtensionRelease} from './get.service.js'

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

const baseReleaseNode = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  id: 'rel-1',
  label: '1.0.0',
  latest: false,
  releaseNotes: 'Initial release',
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('fetchExtensionRelease', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns undefined when no release matches the id', async () => {
    stubFetch({data: {node: null}})

    const result = await fetchExtensionRelease('token', 'missing')
    expect(result).toBeUndefined()
  })

  it('does not fetch source files for a public extension (no READ permission)', async () => {
    const node = {...baseReleaseNode, extension: {cmsHub: {id: 'hub-1', userPermissions: ['WRITE']}, id: 'ext-1'}}
    const fetchMock = stubFetch({data: {node}})

    const result = await fetchExtensionRelease('token', 'rel-1')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result?.id).toBe('rel-1')
    expect(result?.extension).toEqual({cmsHub: {id: 'hub-1', userPermissions: ['WRITE']}, id: 'ext-1'})
    expect(result?.sourceFiles).toBeUndefined()
  })

  it('fetches source files as part of the release for a non-public extension (READ permission)', async () => {
    const node = {
      ...baseReleaseNode,
      extension: {cmsHub: {id: 'hub-1', userPermissions: ['READ', 'WRITE']}, id: 'ext-1'},
    }
    const sourceFiles = [{content: 'export default {}', path: 'index.js'}]
    const fetchMock = stubFetch({data: {node}}, {data: {node: {sourceFiles}}})

    const result = await fetchExtensionRelease('token', 'rel-1')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result?.sourceFiles).toEqual(sourceFiles)
    expect(result?.extension).toEqual({cmsHub: {id: 'hub-1', userPermissions: ['READ', 'WRITE']}, id: 'ext-1'})

    const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
    const {query} = JSON.parse(secondInit.body) as {query: string}
    expect(query).toContain('sourceFiles')
  })

  it('defaults source files to an empty array when the follow-up query returns none', async () => {
    const node = {...baseReleaseNode, extension: {cmsHub: {id: 'hub-1', userPermissions: ['READ']}, id: 'ext-1'}}
    stubFetch({data: {node}}, {data: {node: {}}})

    const result = await fetchExtensionRelease('token', 'rel-1')

    expect(result?.sourceFiles).toEqual([])
  })
})
