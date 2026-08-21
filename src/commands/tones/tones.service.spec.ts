import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Tone} from '../../types/tones.js'

import {
  createContentGenerationTone,
  fetchAllContentGenerationTones,
  fetchContentGenerationTones,
  updateContentGenerationTone,
} from './tones.service.js'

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

const baseTone: Tone = {
  description: 'A test tone',
  id: 'tone-1',
  label: 'My Tone',
}

function makePageResponse(
  tones: Tone[],
  pageInfo: {endCursor?: null | string; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: null | string},
) {
  return {
    data: {
      node: {
        contentGenerationTones: {
          edges: tones.map((node) => ({node})),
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

describe('tones service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchContentGenerationTones', () => {
    it('returns tones and pageInfo from the response', async () => {
      stubFetch(makePageResponse([baseTone], {hasNextPage: false}))

      const result = await fetchContentGenerationTones('token', 'hub-1')

      expect(result.tones).to.deep.equal([baseTone])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty tones and default pageInfo when the connection is missing', async () => {
      stubFetch({data: {node: {contentGenerationTones: null}}})

      const result = await fetchContentGenerationTones('token', 'hub-1')

      expect(result.tones).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the hubId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchContentGenerationTones('token', 'hub-1', {after: 'cursor-a', first: 10})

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

      await fetchContentGenerationTones('token', 'hub-1')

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
            contentGenerationTones: {
              edges: [{node: baseTone}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchContentGenerationTones('token', 'hub-1')

      expect(result.tones).to.deep.equal([baseTone])
    })
  })

  describe('fetchAllContentGenerationTones', () => {
    it('returns all tones from a single page', async () => {
      stubFetch(makePageResponse([baseTone], {hasNextPage: false}))

      const result = await fetchAllContentGenerationTones('token', 'hub-1')

      expect(result).to.deep.equal([baseTone])
    })

    it('paginates through multiple pages until hasNextPage is false', async () => {
      const tone2: Tone = {...baseTone, id: 'tone-2', label: 'Second Tone'}

      stubFetch(
        makePageResponse([baseTone], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([tone2], {endCursor: null, hasNextPage: false}),
      )

      const result = await fetchAllContentGenerationTones('token', 'hub-1')

      expect(result).to.deep.equal([baseTone, tone2])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      stubFetch(makePageResponse([baseTone], {endCursor: null, hasNextPage: true}))

      const result = await fetchAllContentGenerationTones('token', 'hub-1')

      expect(result).to.deep.equal([baseTone])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const tone2: Tone = {...baseTone, id: 'tone-2'}

      const fetchMock = stubFetch(
        makePageResponse([baseTone], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([tone2], {endCursor: null, hasNextPage: false}),
      )

      await fetchAllContentGenerationTones('token', 'hub-1')

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {variables} = JSON.parse(secondInit.body) as {variables: {after: string}}
      expect(variables.after).toBe('cursor-1')
    })
  })

  describe('createContentGenerationTone', () => {
    it('returns the created tone', async () => {
      stubFetch({data: {createContentGenerationTone: baseTone}})

      const result = await createContentGenerationTone('token', {
        cmsHubId: 'hub-1',
        description: 'A test tone',
        label: 'My Tone',
      })

      expect(result).to.deep.equal(baseTone)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationTone: baseTone}})

      await createContentGenerationTone('token', {
        cmsHubId: 'hub-1',
        description: 'A test tone',
        label: 'My Tone',
      })

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {cmsHubId: 'hub-1', description: 'A test tone', label: 'My Tone'},
      })
    })
  })

  describe('updateContentGenerationTone', () => {
    it('returns the updated tone', async () => {
      const updated: Tone = {description: 'Updated', id: 'tone-1', label: 'Updated Tone'}
      stubFetch({data: {updateContentGenerationTone: updated}})

      const result = await updateContentGenerationTone('token', {
        description: 'Updated',
        id: 'tone-1',
        label: 'Updated Tone',
      })

      expect(result).to.deep.equal(updated)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationTone: baseTone}})

      await updateContentGenerationTone('token', {
        description: 'A test tone',
        id: 'tone-1',
        label: 'My Tone',
      })

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {description: 'A test tone', id: 'tone-1', label: 'My Tone'},
      })
    })
  })
})
