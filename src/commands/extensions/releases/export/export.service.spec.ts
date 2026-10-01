import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {fetchExtensionRelease} from '../get/get.service.js'
import {listReleases} from '../releases.service.js'
import {fetchAllExtensionReleasesForExport} from './export.service.js'

vi.mock('../get/get.service.js', () => ({
  fetchExtensionRelease: vi.fn(),
}))

vi.mock('../releases.service.js', () => ({
  listReleases: vi.fn(),
}))

const listReleasesMock = vi.mocked(listReleases)
const fetchExtensionReleaseMock = vi.mocked(fetchExtensionRelease)

function makeRelease(id: string, extensionId: string): ExtensionRelease {
  return {
    actions: [],
    createdDate: '2026-01-01T00:00:00.000Z',
    deprecated: false,
    draft: true,
    envSchema: {},
    extension: {id: extensionId},
    id,
    label: `v-${id}`,
    latest: false,
    releaseNotes: null,
    sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    updatedDate: '2026-01-01T00:00:00.000Z',
  }
}

describe('fetchAllExtensionReleasesForExport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns an empty array when there are no extensions', async () => {
    const result = await fetchAllExtensionReleasesForExport('token', [])
    expect(result).toEqual([])
    expect(listReleasesMock).not.toHaveBeenCalled()
  })

  it('lists releases for each extension and re-fetches each by id', async () => {
    listReleasesMock.mockImplementation(async (_token, extensionId) => [
      {extension: {id: extensionId}, id: `${extensionId}-rel-1`} as ExtensionRelease,
    ])
    fetchExtensionReleaseMock.mockImplementation(async (_token, id) => makeRelease(id, id.split('-rel-')[0]))

    const result = await fetchAllExtensionReleasesForExport('token', [{id: 'ext-1'}, {id: 'ext-2'}])

    expect(listReleasesMock).toHaveBeenCalledWith('token', 'ext-1')
    expect(listReleasesMock).toHaveBeenCalledWith('token', 'ext-2')
    expect(fetchExtensionReleaseMock).toHaveBeenCalledWith('token', 'ext-1-rel-1')
    expect(fetchExtensionReleaseMock).toHaveBeenCalledWith('token', 'ext-2-rel-1')
    expect(result.map((r) => r.id)).toEqual(['ext-1-rel-1', 'ext-2-rel-1'])
  })

  it('skips a release that cannot be re-fetched by id', async () => {
    listReleasesMock.mockResolvedValue([{extension: {id: 'ext-1'}, id: 'rel-1'} as ExtensionRelease])
    fetchExtensionReleaseMock.mockImplementation(async () => {})

    const result = await fetchAllExtensionReleasesForExport('token', [{id: 'ext-1'}])

    expect(result).toEqual([])
  })

  it('reports progress once per extension with a running total', async () => {
    listReleasesMock.mockResolvedValue([{extension: {id: 'ext-1'}, id: 'rel-1'} as ExtensionRelease])
    fetchExtensionReleaseMock.mockResolvedValue(makeRelease('rel-1', 'ext-1'))

    const onProgress = vi.fn()
    await fetchAllExtensionReleasesForExport('token', [{id: 'ext-1'}, {id: 'ext-2'}], onProgress)

    expect(onProgress).toHaveBeenNthCalledWith(1, 'Fetching extension releases... 1 fetched')
    expect(onProgress).toHaveBeenNthCalledWith(2, 'Fetching extension releases... 2 fetched')
  })
})
