import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../types/extensions.js'

import {createExtension, fetchExtensions, listAllExtensions, updateExtension} from './extensions.service.js'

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

function lastRequestVariables(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
  return variables
}

const baseExtension: Extension = {
  cmsHub: {id: 'hub-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'An extension',
  icon: null,
  id: 'ext-1',
  label: 'My Extension',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com/ext',
  visibility: 'PRIVATE',
}

function makePageResponse(
  extensions: Extension[],
  pageInfo: {endCursor?: string | null; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: string | null},
) {
  return {
    data: {
      node: {
        extensions: {
          edges: extensions.map((node) => ({node})),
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

describe('extensions service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchExtensions', () => {
    it('returns extensions and pageInfo from the response', async () => {
      stubFetch(makePageResponse([baseExtension], {hasNextPage: false}))

      const result = await fetchExtensions('token', 'hub-1')

      expect(result.extensions).to.deep.equal([baseExtension])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty extensions and default pageInfo when node is missing', async () => {
      stubFetch({data: {node: null}})

      const result = await fetchExtensions('token', 'hub-1')

      expect(result.extensions).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the hubId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchExtensions('token', 'hub-1', {after: 'cursor-a', first: 10})

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        after: 'cursor-a',
        before: null,
        first: 10,
        hubId: 'hub-1',
        last: null,
      })
    })

    it('sends null for omitted pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchExtensions('token', 'hub-1')

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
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
            extensions: {
              edges: [{node: baseExtension}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchExtensions('token', 'hub-1')

      expect(result.extensions).to.deep.equal([baseExtension])
    })
  })

  describe('listAllExtensions', () => {
    it('returns all extensions from a single page', async () => {
      stubFetch(makePageResponse([baseExtension], {hasNextPage: false}))

      const result = await listAllExtensions('token', 'hub-1')

      expect(result).to.deep.equal([baseExtension])
    })

    it('fetches subsequent pages until hasNextPage is false', async () => {
      const ext2: Extension = {...baseExtension, id: 'ext-2', label: 'Second Extension'}

      stubFetch(
        makePageResponse([baseExtension], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([ext2], {endCursor: null, hasNextPage: false}),
      )

      const result = await listAllExtensions('token', 'hub-1')

      expect(result).to.deep.equal([baseExtension, ext2])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      // Guard against an infinite loop if the API is inconsistent.
      stubFetch(makePageResponse([baseExtension], {endCursor: null, hasNextPage: true}))

      const result = await listAllExtensions('token', 'hub-1')

      expect(result).to.deep.equal([baseExtension])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const ext2: Extension = {...baseExtension, id: 'ext-2'}
      const fetchMock = stubFetch(
        makePageResponse([baseExtension], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([ext2], {endCursor: null, hasNextPage: false}),
      )

      await listAllExtensions('token', 'hub-1')

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {variables} = JSON.parse(secondInit.body) as {variables: {after: string}}
      expect(variables.after).toBe('cursor-1')
    })
  })

  describe('createExtension', () => {
    it('returns the created extension', async () => {
      stubFetch({data: {createExtension: baseExtension}})

      const result = await createExtension('token', {
        cmsHubId: 'hub-1',
        description: 'An extension',
        icon: 'icon.png',
        label: 'My Extension',
        url: 'https://example.com/ext',
      })

      expect(result).to.deep.equal(baseExtension)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {createExtension: baseExtension}})

      await createExtension('token', {
        cmsHubId: 'hub-1',
        description: 'An extension',
        icon: 'icon.png',
        label: 'My Extension',
        url: 'https://example.com/ext',
      })

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        cmsHubId: 'hub-1',
        description: 'An extension',
        icon: 'icon.png',
        label: 'My Extension',
        url: 'https://example.com/ext',
      })
    })
  })

  describe('updateExtension', () => {
    it('returns the updated extension', async () => {
      const updated: Extension = {...baseExtension, label: 'Updated Extension'}
      stubFetch({data: {updateExtension: updated}})

      const result = await updateExtension('token', {id: 'ext-1', label: 'Updated Extension'})

      expect(result).to.deep.equal(updated)
    })

    it('sends only the provided optional fields as variables', async () => {
      const fetchMock = stubFetch({data: {updateExtension: baseExtension}})

      await updateExtension('token', {description: 'New desc', id: 'ext-1'})

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        description: 'New desc',
        id: 'ext-1',
      })
    })

    it('includes only the provided fields in the mutation variable definitions', async () => {
      const fetchMock = stubFetch({data: {updateExtension: baseExtension}})

      await updateExtension('token', {id: 'ext-1', visibility: 'PUBLIC'})

      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {query} = JSON.parse(init.body) as {query: string}
      expect(query).toContain('$visibility: ExtensionVisibility')
      expect(query).not.toContain('$label')
      expect(query).not.toContain('$description')
      expect(query).not.toContain('$url')
      expect(query).not.toContain('$icon')
    })

    it('sends all optional fields when all are provided', async () => {
      const fetchMock = stubFetch({data: {updateExtension: baseExtension}})

      await updateExtension('token', {
        description: 'New desc',
        icon: 'new-icon.png',
        id: 'ext-1',
        label: 'New Label',
        url: 'https://new.example.com',
        visibility: 'PUBLIC',
      })

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        description: 'New desc',
        icon: 'new-icon.png',
        id: 'ext-1',
        label: 'New Label',
        url: 'https://new.example.com',
        visibility: 'PUBLIC',
      })
    })
  })
})
