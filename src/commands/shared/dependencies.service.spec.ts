import {beforeEach, describe, expect, it, vi} from 'vitest'

import {fetchContentGenerationModels} from '../ai-models/ai-models.service.js'
import {fetchAllAudiences} from '../audiences/audiences.service.js'
import {fetchBrands} from '../brands/brands.service.js'
import {fetchCustomTemplate} from '../custom-templates/get/get.service.js'
import {fetchExtension} from '../extensions/get/get.service.js'
import {fetchExtensionInstancesForExport} from '../extensions/instances/export/export.service.js'
import {fetchExtensionRelease} from '../extensions/releases/get/get.service.js'
import {fetchContentFlow} from '../flows/flows.service.js'
import {fetchAllContentGenerationTones} from '../tones/tones.service.js'
import {fetchAllWebhookListenersForExport} from '../webhooks/webhooks.service.js'
import {createResolvers} from './dependencies.service.js'

vi.mock('../ai-models/ai-models.service.js', () => ({
  fetchContentGenerationModels: vi.fn(async () => []),
}))

vi.mock('../audiences/audiences.service.js', () => ({
  fetchAllAudiences: vi.fn(async () => []),
}))

vi.mock('../brands/brands.service.js', () => ({
  fetchBrands: vi.fn(async () => []),
}))

vi.mock('../custom-templates/get/get.service.js', () => ({
  fetchCustomTemplate: vi.fn(async () => {}),
}))

vi.mock('../extensions/get/get.service.js', () => ({
  fetchExtension: vi.fn(async () => {}),
}))

vi.mock('../extensions/instances/export/export.service.js', () => ({
  fetchExtensionInstancesForExport: vi.fn(async () => []),
}))

vi.mock('../extensions/releases/get/get.service.js', () => ({
  fetchExtensionRelease: vi.fn(async () => {}),
}))

vi.mock('../flows/flows.service.js', () => ({
  fetchContentFlow: vi.fn(async () => {}),
}))

vi.mock('../tones/tones.service.js', () => ({
  fetchAllContentGenerationTones: vi.fn(async () => []),
}))

vi.mock('../webhooks/webhooks.service.js', () => ({
  fetchAllWebhookListenersForExport: vi.fn(async () => []),
}))

const fetchModelsMock = vi.mocked(fetchContentGenerationModels)
const fetchAudiencesMock = vi.mocked(fetchAllAudiences)
const fetchBrandsMock = vi.mocked(fetchBrands)
const fetchCustomTemplateMock = vi.mocked(fetchCustomTemplate)
const fetchExtensionMock = vi.mocked(fetchExtension)
const fetchExtensionInstancesMock = vi.mocked(fetchExtensionInstancesForExport)
const fetchExtensionReleaseMock = vi.mocked(fetchExtensionRelease)
const fetchContentFlowMock = vi.mocked(fetchContentFlow)
const fetchTonesMock = vi.mocked(fetchAllContentGenerationTones)
const fetchWebhooksMock = vi.mocked(fetchAllWebhookListenersForExport)

function makeModel(overrides?: {enabled?: boolean; id?: string; label?: string}) {
  return {
    description: 'A model',
    enabled: overrides?.enabled ?? true,
    id: overrides?.id ?? 'model-1',
    inputModalities: {image: false},
    label: overrides?.label ?? 'GPT-4',
    lifecycle: {retirementDate: null, stage: 'ga'},
    outputModalities: {structuredOutputs: {supported: true}, text: {supported: true}},
    provider: {imageFile: null, label: 'OpenAI'},
  }
}

describe('createResolvers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a resolver for every entity kind', () => {
    const resolvers = createResolvers('tok', 'hub-1')
    for (const kind of [
      'ai-model',
      'audience',
      'brand',
      'custom-template',
      'extension',
      'extension-instance',
      'extension-release',
      'flow',
      'tone',
      'webhook',
    ] as const) {
      expect(typeof resolvers[kind]).toBe('function')
    }
  })

  describe('ai-model resolver', () => {
    it('calls fetchContentGenerationModels with the correct token and hubId', async () => {
      const resolve = createResolvers('tok', 'hub-1')['ai-model']
      await resolve('model-1')
      expect(fetchModelsMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns {id, label, enabled} for the matched model', async () => {
      fetchModelsMock.mockResolvedValue([makeModel({enabled: false, id: 'model-1', label: 'Claude'})])
      const resolve = createResolvers('tok', 'hub-1')['ai-model']
      expect(await resolve('model-1')).toEqual(makeModel({enabled: false, id: 'model-1', label: 'Claude'}))
    })

    it('returns undefined when the model id is not found', async () => {
      fetchModelsMock.mockResolvedValue([makeModel({id: 'model-1'})])
      const resolve = createResolvers('tok', 'hub-1')['ai-model']
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the model list once across multiple lookups', async () => {
      fetchModelsMock.mockResolvedValue([makeModel({id: 'model-1'})])
      const resolve = createResolvers('tok', 'hub-1')['ai-model']
      await resolve('model-1')
      await resolve('model-1')
      expect(fetchModelsMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('audience resolver', () => {
    it('calls fetchAllAudiences with the correct token and hubId', async () => {
      const {audience: resolve} = createResolvers('tok', 'hub-1')
      await resolve('aud-1')
      expect(fetchAudiencesMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns the audience when found by id', async () => {
      const audience = {
        ageRangeMax: 35,
        ageRangeMin: 18,
        description: null,
        gender: 'all',
        id: 'aud-1',
        label: 'Adults',
      }
      fetchAudiencesMock.mockResolvedValue([audience])
      const {audience: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('aud-1')).toEqual(audience)
    })

    it('returns undefined when the audience id is not found', async () => {
      fetchAudiencesMock.mockResolvedValue([])
      const {audience: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the audience list once across multiple lookups', async () => {
      const audience = {
        ageRangeMax: 35,
        ageRangeMin: 18,
        description: null,
        gender: 'all',
        id: 'aud-1',
        label: 'Adults',
      }
      fetchAudiencesMock.mockResolvedValue([audience])
      const {audience: resolve} = createResolvers('tok', 'hub-1')
      await resolve('aud-1')
      await resolve('aud-1')
      expect(fetchAudiencesMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('brand resolver', () => {
    it('calls fetchBrands with the correct token and hubId', async () => {
      const {brand: resolve} = createResolvers('tok', 'hub-1')
      await resolve('brand-1')
      expect(fetchBrandsMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns the brand when found by id', async () => {
      const brand = {
        brandName: null,
        brandRuleExclusions: [],
        brandRuleSubstitutions: [],
        brandValues: [],
        id: 'brand-1',
        label: 'Acme',
        locale: 'en-GB',
        tone: null,
      }
      fetchBrandsMock.mockResolvedValue([brand])
      const {brand: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('brand-1')).toEqual(brand)
    })

    it('returns undefined when the brand id is not found', async () => {
      fetchBrandsMock.mockResolvedValue([])
      const {brand: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the brand list once across multiple lookups', async () => {
      fetchBrandsMock.mockResolvedValue([
        {
          brandName: null,
          brandRuleExclusions: [],
          brandRuleSubstitutions: [],
          brandValues: [],
          id: 'brand-1',
          label: 'Acme',
          locale: 'en-GB',
          tone: null,
        },
      ])
      const {brand: resolve} = createResolvers('tok', 'hub-1')
      await resolve('brand-1')
      await resolve('brand-1')
      expect(fetchBrandsMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('custom-template resolver', () => {
    it('calls fetchCustomTemplate with the correct token and id', async () => {
      const resolve = createResolvers('tok', 'hub-1')['custom-template']
      await resolve('ct-1')
      expect(fetchCustomTemplateMock).toHaveBeenCalledWith('tok', 'ct-1')
    })

    it('returns the result of fetchCustomTemplate', async () => {
      const template = {id: 'ct-1', label: 'My Template'}
      fetchCustomTemplateMock.mockResolvedValue(template as never)
      const resolve = createResolvers('tok', 'hub-1')['custom-template']
      expect(await resolve('ct-1')).toEqual(template)
    })

    it('calls fetchCustomTemplate on every lookup (no caching)', async () => {
      const resolve = createResolvers('tok', 'hub-1')['custom-template']
      await resolve('ct-1')
      await resolve('ct-1')
      expect(fetchCustomTemplateMock).toHaveBeenCalledTimes(2)
    })
  })

  describe('extension resolver', () => {
    it('calls fetchExtension with the correct token and id', async () => {
      const {extension: resolve} = createResolvers('tok', 'hub-1')
      await resolve('ext-1')
      expect(fetchExtensionMock).toHaveBeenCalledWith('tok', 'ext-1')
    })

    it('returns the result of fetchExtension', async () => {
      const extension = {id: 'ext-1', label: 'My Extension'}
      fetchExtensionMock.mockResolvedValue(extension as never)
      const {extension: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('ext-1')).toEqual(extension)
    })
  })

  describe('extension-instance resolver', () => {
    it('calls fetchExtensionInstancesForExport with the correct token and hubId', async () => {
      const resolve = createResolvers('tok', 'hub-1')['extension-instance']
      await resolve('inst-1')
      expect(fetchExtensionInstancesMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns the instance when found by id', async () => {
      const instance = {extension: {id: 'ext-1'}, id: 'inst-1', label: 'My Instance'}
      fetchExtensionInstancesMock.mockResolvedValue([instance] as never)
      const resolve = createResolvers('tok', 'hub-1')['extension-instance']
      expect(await resolve('inst-1')).toEqual(instance)
    })

    it('returns undefined when the instance id is not found', async () => {
      fetchExtensionInstancesMock.mockResolvedValue([])
      const resolve = createResolvers('tok', 'hub-1')['extension-instance']
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the instance list once across multiple lookups', async () => {
      fetchExtensionInstancesMock.mockResolvedValue([{extension: {id: 'ext-1'}, id: 'inst-1', label: 'I'}] as never)
      const resolve = createResolvers('tok', 'hub-1')['extension-instance']
      await resolve('inst-1')
      await resolve('inst-1')
      expect(fetchExtensionInstancesMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('extension-release resolver', () => {
    it('calls fetchExtensionRelease with the correct token and id', async () => {
      const resolve = createResolvers('tok', 'hub-1')['extension-release']
      await resolve('rel-1')
      expect(fetchExtensionReleaseMock).toHaveBeenCalledWith('tok', 'rel-1')
    })

    it('returns the result of fetchExtensionRelease', async () => {
      const release = {extension: {id: 'ext-1'}, id: 'rel-1', label: 'v1'}
      fetchExtensionReleaseMock.mockResolvedValue(release as never)
      const resolve = createResolvers('tok', 'hub-1')['extension-release']
      expect(await resolve('rel-1')).toEqual(release)
    })
  })

  describe('flow resolver', () => {
    it('calls fetchContentFlow with the correct token and id', async () => {
      const {flow: resolve} = createResolvers('tok', 'hub-1')
      await resolve('flow-1')
      expect(fetchContentFlowMock).toHaveBeenCalledWith('tok', 'flow-1')
    })

    it('returns the result of fetchContentFlow', async () => {
      const flow = {flow: '{}', id: 'flow-1', label: 'My Flow'}
      fetchContentFlowMock.mockResolvedValue(flow as never)
      const {flow: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('flow-1')).toEqual(flow)
    })
  })

  describe('tone resolver', () => {
    it('calls fetchAllContentGenerationTones with the correct token and hubId', async () => {
      const {tone: resolve} = createResolvers('tok', 'hub-1')
      await resolve('tone-1')
      expect(fetchTonesMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns the tone when found by id', async () => {
      const tone = {description: 'Friendly', id: 'tone-1', label: 'Casual'}
      fetchTonesMock.mockResolvedValue([tone])
      const {tone: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('tone-1')).toEqual(tone)
    })

    it('returns undefined when the tone id is not found', async () => {
      fetchTonesMock.mockResolvedValue([])
      const {tone: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the tone list once across multiple lookups', async () => {
      fetchTonesMock.mockResolvedValue([{description: '', id: 'tone-1', label: 'T'}])
      const {tone: resolve} = createResolvers('tok', 'hub-1')
      await resolve('tone-1')
      await resolve('tone-1')
      expect(fetchTonesMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('webhook resolver', () => {
    it('calls fetchAllWebhookListenersForExport with the correct token and hubId', async () => {
      const {webhook: resolve} = createResolvers('tok', 'hub-1')
      await resolve('wh-1')
      expect(fetchWebhooksMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('returns the webhook when found by id', async () => {
      const webhook = {id: 'wh-1', label: 'My Webhook'}
      fetchWebhooksMock.mockResolvedValue([webhook] as never)
      const {webhook: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('wh-1')).toEqual(webhook)
    })

    it('returns undefined when the webhook id is not found', async () => {
      fetchWebhooksMock.mockResolvedValue([])
      const {webhook: resolve} = createResolvers('tok', 'hub-1')
      expect(await resolve('missing')).toBeUndefined()
    })

    it('only fetches the webhook list once across multiple lookups', async () => {
      fetchWebhooksMock.mockResolvedValue([{id: 'wh-1', label: 'W'}] as never)
      const {webhook: resolve} = createResolvers('tok', 'hub-1')
      await resolve('wh-1')
      await resolve('wh-1')
      expect(fetchWebhooksMock).toHaveBeenCalledTimes(1)
    })
  })
})
