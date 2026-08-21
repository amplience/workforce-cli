import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../types/brands.js'

import {createBrand, fetchBrands, parseBrandFile, updateBrand} from './brands.service.js'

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

const baseBrand: Brand = {
  brandName: null,
  brandRuleExclusions: ['badword'],
  brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
  brandValues: [{description: 'We care', label: 'Empathy'}],
  id: 'brand-1',
  label: 'My Brand',
  locale: 'en_US',
  tone: {id: 'tone-1', label: 'Friendly'},
}

describe('brands service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchBrands', () => {
    it('returns brands from the response', async () => {
      stubFetch({data: {node: {contentGenerationBrandVoices: {edges: [{node: baseBrand}]}}}})

      const result = await fetchBrands('token', 'hub-1')

      expect(result).to.deep.equal([baseBrand])
    })

    it('returns an empty array when edges are missing', async () => {
      stubFetch({data: {node: {contentGenerationBrandVoices: {}}}})

      const result = await fetchBrands('token', 'hub-1')

      expect(result).to.deep.equal([])
    })

    it('skips edges with no node', async () => {
      stubFetch({
        data: {
          node: {
            contentGenerationBrandVoices: {
              edges: [{node: baseBrand}, {node: null}, {node: undefined}],
            },
          },
        },
      })

      const result = await fetchBrands('token', 'hub-1')

      expect(result).to.deep.equal([baseBrand])
    })

    it('sends the hubId as a variable', async () => {
      const fetchMock = stubFetch({data: {node: {contentGenerationBrandVoices: {edges: []}}}})

      await fetchBrands('token', 'hub-1')

      expect(requestVariables(fetchMock)).to.deep.equal({hubId: 'hub-1'})
    })
  })

  describe('parseBrandFile', () => {
    it('extracts all fields from a well-formed brand object', () => {
      const raw = {
        brandName: 'Acme',
        brandRuleExclusions: ['spam'],
        brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
        brandValues: [{description: 'We care', label: 'Empathy'}],
        id: 'brand-1',
        label: 'My Brand',
        locale: 'en_US',
        tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'},
      }

      expect(parseBrandFile(raw)).to.deep.equal({
        brandName: 'Acme',
        brandRuleExclusions: ['spam'],
        brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
        brandValues: [{description: 'We care', label: 'Empathy'}],
        id: 'brand-1',
        label: 'My Brand',
        locale: 'en_US',
        toneDescription: 'Warm',
        toneId: 'tone-1',
        toneLabel: 'Friendly',
      })
    })

    it('returns undefined for missing optional fields', () => {
      const result = parseBrandFile({})

      expect(result).to.deep.equal({
        brandName: undefined,
        brandRuleExclusions: undefined,
        brandRuleSubstitutions: undefined,
        brandValues: undefined,
        id: undefined,
        label: undefined,
        locale: undefined,
        toneDescription: undefined,
        toneId: undefined,
        toneLabel: undefined,
      })
    })

    it('returns undefined for fields with wrong types', () => {
      const result = parseBrandFile({
        brandName: 42,
        id: true,
        label: null,
        locale: {},
      })

      expect(result.brandName).to.equal(undefined)
      expect(result.id).to.equal(undefined)
      expect(result.label).to.equal(undefined)
      expect(result.locale).to.equal(undefined)
    })

    it('filters non-string items from brandRuleExclusions', () => {
      const result = parseBrandFile({brandRuleExclusions: ['keep', 42, null, 'also-keep']})

      expect(result.brandRuleExclusions).to.deep.equal(['keep', 'also-keep'])
    })

    it('returns undefined for brandRuleExclusions when not an array', () => {
      const result = parseBrandFile({brandRuleExclusions: 'not-an-array'})

      expect(result.brandRuleExclusions).to.equal(undefined)
    })

    it('filters invalid items from brandValues', () => {
      const result = parseBrandFile({
        brandValues: [{description: 'desc', label: 'valid'}, {description: 42, label: 'bad'}, null],
      })

      expect(result.brandValues).to.deep.equal([{description: 'desc', label: 'valid'}])
    })

    it('returns undefined for brandValues when not an array', () => {
      const result = parseBrandFile({brandValues: 'not-an-array'})

      expect(result.brandValues).to.equal(undefined)
    })

    it('filters invalid items from brandRuleSubstitutions', () => {
      const result = parseBrandFile({
        brandRuleSubstitutions: [{substitute: 'great', term: 'good'}, {substitute: 123, term: 'bad'}, null],
      })

      expect(result.brandRuleSubstitutions).to.deep.equal([{substitute: 'great', term: 'good'}])
    })

    it('returns undefined for brandRuleSubstitutions when not an array', () => {
      const result = parseBrandFile({brandRuleSubstitutions: 'not-an-array'})

      expect(result.brandRuleSubstitutions).to.equal(undefined)
    })

    it('returns undefined tone fields when tone is null', () => {
      const result = parseBrandFile({tone: null})

      expect(result.toneId).to.equal(undefined)
      expect(result.toneLabel).to.equal(undefined)
      expect(result.toneDescription).to.equal(undefined)
    })
  })

  describe('createBrand', () => {
    const baseCreateInput = {
      brandRuleExclusions: ['badword'],
      brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
      brandValues: [{description: 'We care', label: 'Empathy'}],
      cmsHubId: 'hub-1',
      label: 'My Brand',
      locale: 'en_US',
    }

    it('returns the created brand', async () => {
      stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      const result = await createBrand('token', baseCreateInput)

      expect(result).to.deep.equal(baseBrand)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      await createBrand('token', baseCreateInput)

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {
          brandRuleExclusions: ['badword'],
          brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
          brandValues: [{description: 'We care', label: 'Empathy'}],
          cmsHubId: 'hub-1',
          label: 'My Brand',
          locale: 'en_US',
        },
      })
    })

    it('includes brandName when provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      await createBrand('token', {...baseCreateInput, brandName: 'Acme'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.brandName).toBe('Acme')
    })

    it('omits brandName when not provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      await createBrand('token', baseCreateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('brandName')
    })

    it('includes tone when provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      await createBrand('token', {...baseCreateInput, tone: 'tone-1'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.tone).toBe('tone-1')
    })

    it('omits tone when not provided', async () => {
      const fetchMock = stubFetch({data: {createContentGenerationBrandVoice: baseBrand}})

      await createBrand('token', baseCreateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('tone')
    })
  })

  describe('updateBrand', () => {
    const baseUpdateInput = {
      brandRuleExclusions: ['badword'],
      brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
      brandValues: [{description: 'We care', label: 'Empathy'}],
      id: 'brand-1',
      label: 'My Brand',
      locale: 'en_US',
    }

    it('returns the updated brand', async () => {
      stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      const result = await updateBrand('token', baseUpdateInput)

      expect(result).to.deep.equal(baseBrand)
    })

    it('sends all required fields as variables', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      await updateBrand('token', baseUpdateInput)

      expect(requestVariables(fetchMock)).to.deep.equal({
        input: {
          brandRuleExclusions: ['badword'],
          brandRuleSubstitutions: [{substitute: 'great', term: 'good'}],
          brandValues: [{description: 'We care', label: 'Empathy'}],
          id: 'brand-1',
          label: 'My Brand',
          locale: 'en_US',
        },
      })
    })

    it('includes brandName when provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      await updateBrand('token', {...baseUpdateInput, brandName: 'Acme'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.brandName).toBe('Acme')
    })

    it('omits brandName when not provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      await updateBrand('token', baseUpdateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('brandName')
    })

    it('includes tone when provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      await updateBrand('token', {...baseUpdateInput, tone: 'tone-1'})

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input.tone).toBe('tone-1')
    })

    it('omits tone when not provided', async () => {
      const fetchMock = stubFetch({data: {updateContentGenerationBrandVoice: baseBrand}})

      await updateBrand('token', baseUpdateInput)

      const vars = requestVariables(fetchMock) as {input: Record<string, unknown>}
      expect(vars.input).not.toHaveProperty('tone')
    })
  })
})
