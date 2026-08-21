import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../types/audiences.js'

import {
  createAudience,
  fetchAllAudiences,
  fetchAudiences,
  parseAudienceFile,
  updateAudience,
} from './audiences.service.js'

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

const baseAudience: Audience = {
  ageRangeMax: 35,
  ageRangeMin: 25,
  description: 'Young professionals',
  gender: 'all',
  id: 'audience-1',
  label: 'Young Professionals',
}

function makePageResponse(
  audiences: Audience[],
  pageInfo: {endCursor?: null | string; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: null | string},
) {
  return {
    data: {
      node: {
        contentGenerationAudiences: {
          edges: audiences.map((node) => ({node})),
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

describe('audiences service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchAudiences', () => {
    it('returns audiences and pageInfo from the response', async () => {
      stubFetch(makePageResponse([baseAudience], {hasNextPage: false}))

      const result = await fetchAudiences('token', 'hub-1')

      expect(result.audiences).to.deep.equal([baseAudience])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty audiences and default pageInfo when the connection is missing', async () => {
      stubFetch({data: {node: {contentGenerationAudiences: null}}})

      const result = await fetchAudiences('token', 'hub-1')

      expect(result.audiences).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the hubId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchAudiences('token', 'hub-1', {after: 'cursor-a', first: 10})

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

      await fetchAudiences('token', 'hub-1')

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
            contentGenerationAudiences: {
              edges: [{node: baseAudience}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchAudiences('token', 'hub-1')

      expect(result.audiences).to.deep.equal([baseAudience])
    })
  })

  describe('fetchAllAudiences', () => {
    it('returns all audiences from a single page', async () => {
      stubFetch(makePageResponse([baseAudience], {hasNextPage: false}))

      const result = await fetchAllAudiences('token', 'hub-1')

      expect(result).to.deep.equal([baseAudience])
    })

    it('paginates through multiple pages until hasNextPage is false', async () => {
      const audience2: Audience = {...baseAudience, id: 'audience-2', label: 'Seniors'}

      stubFetch(
        makePageResponse([baseAudience], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([audience2], {endCursor: null, hasNextPage: false}),
      )

      const result = await fetchAllAudiences('token', 'hub-1')

      expect(result).to.deep.equal([baseAudience, audience2])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      stubFetch(makePageResponse([baseAudience], {endCursor: null, hasNextPage: true}))

      const result = await fetchAllAudiences('token', 'hub-1')

      expect(result).to.deep.equal([baseAudience])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const audience2: Audience = {...baseAudience, id: 'audience-2'}

      const fetchMock = stubFetch(
        makePageResponse([baseAudience], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([audience2], {endCursor: null, hasNextPage: false}),
      )

      await fetchAllAudiences('token', 'hub-1')

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {variables} = JSON.parse(secondInit.body) as {variables: {after: string}}
      expect(variables.after).toBe('cursor-1')
    })
  })

  describe('parseAudienceFile', () => {
    it('extracts all fields from a well-formed audience object', () => {
      const raw = {
        ageRangeMax: 35,
        ageRangeMin: 25,
        description: 'Young professionals',
        gender: 'all',
        id: 'audience-1',
        label: 'Young Professionals',
      }

      expect(parseAudienceFile(raw)).to.deep.equal({
        ageRangeMax: 35,
        ageRangeMin: 25,
        description: 'Young professionals',
        gender: 'all',
        id: 'audience-1',
        label: 'Young Professionals',
      })
    })

    it('returns undefined for missing optional fields', () => {
      const result = parseAudienceFile({})

      expect(result).to.deep.equal({
        ageRangeMax: undefined,
        ageRangeMin: undefined,
        description: undefined,
        gender: undefined,
        id: undefined,
        label: undefined,
      })
    })

    it('returns undefined for string fields with wrong types', () => {
      const result = parseAudienceFile({gender: 42, id: true, label: null})

      expect(result.gender).to.equal(undefined)
      expect(result.id).to.equal(undefined)
      expect(result.label).to.equal(undefined)
    })

    it('returns undefined for number fields with wrong types', () => {
      const result = parseAudienceFile({ageRangeMax: '35', ageRangeMin: null})

      expect(result.ageRangeMax).to.equal(undefined)
      expect(result.ageRangeMin).to.equal(undefined)
    })
  })

  describe('createAudience', () => {
    const baseCreateInput = {
      ageRangeMax: 35,
      ageRangeMin: 25,
      cmsHubId: 'hub-1',
      gender: 'all',
      label: 'Young Professionals',
    }

    it('returns the created audience', async () => {
      stubFetch({data: {createContentGenerationAudience: baseAudience}})

      const result = await createAudience('token', baseCreateInput)

      expect(result).to.deep.equal(baseAudience)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationAudience: baseAudience}})

      await createAudience('token', baseCreateInput)

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {
          ageRangeMax: 35,
          ageRangeMin: 25,
          cmsHubId: 'hub-1',
          gender: 'all',
          label: 'Young Professionals',
        },
      })
    })

    it('includes description when provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationAudience: baseAudience}})

      await createAudience('token', {...baseCreateInput, description: 'Young professionals'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.description).toBe('Young professionals')
    })

    it('omits description when not provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationAudience: baseAudience}})

      await createAudience('token', baseCreateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('description')
    })
  })

  describe('updateAudience', () => {
    const baseUpdateInput = {
      ageRangeMax: 35,
      ageRangeMin: 25,
      gender: 'all',
      id: 'audience-1',
      label: 'Young Professionals',
    }

    it('returns the updated audience', async () => {
      stubFetch({data: {updateContentGenerationAudience: baseAudience}})

      const result = await updateAudience('token', baseUpdateInput)

      expect(result).to.deep.equal(baseAudience)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationAudience: baseAudience}})

      await updateAudience('token', baseUpdateInput)

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {
          ageRangeMax: 35,
          ageRangeMin: 25,
          gender: 'all',
          id: 'audience-1',
          label: 'Young Professionals',
        },
      })
    })

    it('includes description when provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationAudience: baseAudience}})

      await updateAudience('token', {...baseUpdateInput, description: 'Young professionals'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.description).toBe('Young professionals')
    })

    it('omits description when not provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationAudience: baseAudience}})

      await updateAudience('token', baseUpdateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('description')
    })
  })
})
