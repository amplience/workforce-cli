import {afterEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../types/extensions.js'

import {
  createExtensionRelease,
  fetchExtensionReleases,
  listReleases,
  toSourceFiles,
  updateExtensionRelease,
} from './releases.service.js'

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

function requestBody(
  fetchMock: ReturnType<typeof vi.fn>,
  callIndex = 0,
): {query: string; variables: Record<string, unknown>} {
  const [, init] = fetchMock.mock.calls[callIndex] as [string, {body: string}]
  return JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
}

const baseRelease: ExtensionRelease = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: '1.0.0',
  latest: false,
  releaseNotes: null,
  sourceFiles: [],
  updatedDate: '2024-01-02T00:00:00Z',
}

function makePageResponse(
  releases: ExtensionRelease[],
  pageInfo: {endCursor?: null | string; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: null | string},
) {
  return {
    data: {
      node: {
        releases: {
          edges: releases.map((node) => ({node})),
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

describe('releases service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('toSourceFiles', () => {
    it('returns an array of source files for a valid input', () => {
      const result = toSourceFiles([
        {content: 'export default {}', path: 'index.js'},
        {content: 'body { margin: 0 }', path: 'style.css'},
      ])

      expect(result).to.deep.equal([
        {content: 'export default {}', path: 'index.js'},
        {content: 'body { margin: 0 }', path: 'style.css'},
      ])
    })

    it('returns an empty array for an empty input array', () => {
      expect(toSourceFiles([])).to.deep.equal([])
    })

    it('returns null when the value is not an array', () => {
      expect(toSourceFiles(null)).toBeNull()
      expect(toSourceFiles('string')).toBeNull()
      expect(toSourceFiles(42)).toBeNull()
      expect(toSourceFiles({})).toBeNull()
    })

    it('returns null when an entry is missing path', () => {
      expect(toSourceFiles([{content: 'export default {}'}])).toBeNull()
    })

    it('returns null when an entry is missing content', () => {
      expect(toSourceFiles([{path: 'index.js'}])).toBeNull()
    })

    it('returns null when path is not a string', () => {
      expect(toSourceFiles([{content: 'export default {}', path: 42}])).toBeNull()
    })

    it('returns null when content is not a string', () => {
      expect(toSourceFiles([{content: true, path: 'index.js'}])).toBeNull()
    })
  })

  describe('fetchExtensionReleases', () => {
    it('returns releases and pageInfo from the response', async () => {
      stubFetch(makePageResponse([baseRelease], {hasNextPage: false}))

      const result = await fetchExtensionReleases('token', 'ext-1')

      expect(result.releases).to.deep.equal([baseRelease])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty releases and default pageInfo when node is missing', async () => {
      stubFetch({data: {node: null}})

      const result = await fetchExtensionReleases('token', 'ext-1')

      expect(result.releases).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the extensionId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchExtensionReleases('token', 'ext-1', {after: 'cursor-a', first: 10})

      expect(requestBody(fetchMock).variables).to.deep.equal({
        after: 'cursor-a',
        before: null,
        extensionId: 'ext-1',
        first: 10,
        last: null,
      })
    })

    it('sends null for omitted pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchExtensionReleases('token', 'ext-1')

      expect(requestBody(fetchMock).variables).to.deep.equal({
        after: null,
        before: null,
        extensionId: 'ext-1',
        first: null,
        last: null,
      })
    })

    it('skips edges with no node', async () => {
      stubFetch({
        data: {
          node: {
            releases: {
              edges: [{node: baseRelease}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchExtensionReleases('token', 'ext-1')

      expect(result.releases).to.deep.equal([baseRelease])
    })
  })

  describe('listReleases', () => {
    it('returns all releases from a single page', async () => {
      stubFetch(makePageResponse([baseRelease], {hasNextPage: false}))

      const result = await listReleases('token', 'ext-1')

      expect(result).to.deep.equal([baseRelease])
    })

    it('fetches subsequent pages until hasNextPage is false', async () => {
      const rel2: ExtensionRelease = {...baseRelease, id: 'rel-2', label: '2.0.0'}

      stubFetch(
        makePageResponse([baseRelease], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([rel2], {endCursor: null, hasNextPage: false}),
      )

      const result = await listReleases('token', 'ext-1')

      expect(result).to.deep.equal([baseRelease, rel2])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      stubFetch(makePageResponse([baseRelease], {endCursor: null, hasNextPage: true}))

      const result = await listReleases('token', 'ext-1')

      expect(result).to.deep.equal([baseRelease])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const rel2: ExtensionRelease = {...baseRelease, id: 'rel-2'}
      const fetchMock = stubFetch(
        makePageResponse([baseRelease], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([rel2], {endCursor: null, hasNextPage: false}),
      )

      await listReleases('token', 'ext-1')

      expect(requestBody(fetchMock, 1).variables.after).toBe('cursor-1')
    })
  })

  describe('createExtensionRelease', () => {
    it('returns the created release', async () => {
      stubFetch({data: {createExtensionRelease: baseRelease}})

      const result = await createExtensionRelease('token', {
        extensionId: 'ext-1',
        label: '1.0.0',
        sourceFiles: [{content: 'export default {}', path: 'index.js'}],
      })

      expect(result).to.deep.equal(baseRelease)
    })

    it('sends required fields and omits optional fields when not provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionRelease: baseRelease}})

      await createExtensionRelease('token', {
        extensionId: 'ext-1',
        label: '1.0.0',
        sourceFiles: [{content: 'export default {}', path: 'index.js'}],
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        extensionId: 'ext-1',
        label: '1.0.0',
        sourceFiles: [{content: 'export default {}', path: 'index.js'}],
      })
    })

    it('includes optional fields in variables when provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionRelease: baseRelease}})

      await createExtensionRelease('token', {
        draft: false,
        extensionId: 'ext-1',
        label: '1.0.0',
        latest: true,
        releaseNotes: 'Initial release',
        sourceFiles: [],
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        draft: false,
        extensionId: 'ext-1',
        label: '1.0.0',
        latest: true,
        releaseNotes: 'Initial release',
        sourceFiles: [],
      })
    })

    it('includes optional field definitions in the mutation only when provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionRelease: baseRelease}})

      await createExtensionRelease('token', {
        extensionId: 'ext-1',
        label: '1.0.0',
        releaseNotes: 'First release',
        sourceFiles: [],
      })

      const {query} = requestBody(fetchMock)
      expect(query).toContain('$releaseNotes: String')
      expect(query).not.toContain('$draft')
      expect(query).not.toContain('$latest')
    })
  })

  describe('updateExtensionRelease', () => {
    it('returns the updated release', async () => {
      const updated: ExtensionRelease = {...baseRelease, label: '1.0.1'}
      stubFetch({data: {updateExtensionRelease: updated}})

      const result = await updateExtensionRelease('token', {id: 'rel-1', label: '1.0.1'})

      expect(result).to.deep.equal(updated)
    })

    it('sends only the id when no optional fields are provided', async () => {
      const fetchMock = stubFetch({data: {updateExtensionRelease: baseRelease}})

      await updateExtensionRelease('token', {id: 'rel-1'})

      expect(requestBody(fetchMock).variables).to.deep.equal({id: 'rel-1'})
    })

    it('sends only the provided optional fields', async () => {
      const fetchMock = stubFetch({data: {updateExtensionRelease: baseRelease}})

      await updateExtensionRelease('token', {deprecated: true, id: 'rel-1'})

      expect(requestBody(fetchMock).variables).to.deep.equal({deprecated: true, id: 'rel-1'})
    })

    it('includes only provided field definitions in the mutation', async () => {
      const fetchMock = stubFetch({data: {updateExtensionRelease: baseRelease}})

      await updateExtensionRelease('token', {id: 'rel-1', latest: true})

      const {query} = requestBody(fetchMock)
      expect(query).toContain('$latest: Boolean')
      expect(query).not.toContain('$label')
      expect(query).not.toContain('$deprecated')
      expect(query).not.toContain('$draft')
      expect(query).not.toContain('$releaseNotes')
      expect(query).not.toContain('$sourceFiles')
    })

    it('sends all optional fields when all are provided', async () => {
      const fetchMock = stubFetch({data: {updateExtensionRelease: baseRelease}})
      const sourceFiles = [{content: 'export default {}', path: 'index.js'}]

      await updateExtensionRelease('token', {
        deprecated: false,
        draft: false,
        id: 'rel-1',
        label: '2.0.0',
        latest: true,
        releaseNotes: 'Big update',
        sourceFiles,
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        deprecated: false,
        draft: false,
        id: 'rel-1',
        label: '2.0.0',
        latest: true,
        releaseNotes: 'Big update',
        sourceFiles,
      })
    })
  })
})
