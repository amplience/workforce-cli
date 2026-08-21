import {afterEach, describe, expect, it, vi} from 'vitest'

import type {AIModel} from '../../types/ai-models.js'

import {
  disableContentGenerationModel,
  enableContentGenerationModel,
  fetchContentGenerationModels,
} from './ai-models.service.js'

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

const baseModel: Omit<AIModel, 'enabled'> = {
  description: 'A test model',
  id: 'model-1',
  inputModalities: {image: true},
  label: 'Test Model',
  lifecycle: {retirementDate: null, stage: 'GA'},
  outputModalities: {
    structuredOutputs: {supported: true},
    text: {supported: true},
  },
  provider: {imageFile: null, label: 'Acme'},
}

describe('ai-models service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('fetchContentGenerationModels', () => {
    it('returns models with the enabled flag flattened onto each entry', async () => {
      stubFetch({
        data: {
          node: {
            contentGenerationModels: [
              {enabled: true, model: baseModel},
              {enabled: false, model: {...baseModel, id: 'model-2', label: 'Other Model'}},
            ],
          },
        },
      })

      const result = await fetchContentGenerationModels('token', 'hub-1')

      expect(result).to.deep.equal([
        {...baseModel, enabled: true},
        {...baseModel, enabled: false, id: 'model-2', label: 'Other Model'},
      ])
    })

    it('defaults enabled to false when the flag is missing', async () => {
      stubFetch({
        data: {
          node: {
            contentGenerationModels: [{model: baseModel}],
          },
        },
      })

      const result = await fetchContentGenerationModels('token', 'hub-1')

      expect(result[0]?.enabled).toBe(false)
    })

    it('returns an empty array when contentGenerationModels is missing', async () => {
      stubFetch({data: {node: {}}})

      const result = await fetchContentGenerationModels('token', 'hub-1')

      expect(result).to.deep.equal([])
    })

    it('skips entries with no model', async () => {
      stubFetch({
        data: {
          node: {
            contentGenerationModels: [{enabled: true, model: baseModel}, {enabled: false}, {model: null}],
          },
        },
      })

      const result = await fetchContentGenerationModels('token', 'hub-1')

      expect(result).to.deep.equal([{...baseModel, enabled: true}])
    })

    it('sends the hubId as a variable', async () => {
      const fetchMock = stubFetch({data: {node: {contentGenerationModels: []}}})

      await fetchContentGenerationModels('token', 'hub-1')

      expect(requestVariables(fetchMock)).to.deep.equal({hubId: 'hub-1'})
    })
  })

  describe('enableContentGenerationModel', () => {
    it('returns true when the mutation succeeds', async () => {
      stubFetch({data: {enableContentGenerationModel: true}})

      const result = await enableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(result).toBe(true)
    })

    it('returns false when the mutation result is missing', async () => {
      stubFetch({data: {}})

      const result = await enableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(result).toBe(false)
    })

    it('sends cmsHubId and id as variables', async () => {
      const fetchMock = stubFetch({data: {enableContentGenerationModel: true}})

      await enableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(requestVariables(fetchMock)).to.deep.equal({input: {cmsHubId: 'hub-1', id: 'model-1'}})
    })
  })

  describe('disableContentGenerationModel', () => {
    it('returns true when the mutation succeeds', async () => {
      stubFetch({data: {disableContentGenerationModel: true}})

      const result = await disableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(result).toBe(true)
    })

    it('returns false when the mutation result is missing', async () => {
      stubFetch({data: {}})

      const result = await disableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(result).toBe(false)
    })

    it('sends cmsHubId and id as variables', async () => {
      const fetchMock = stubFetch({data: {disableContentGenerationModel: true}})

      await disableContentGenerationModel('token', 'hub-1', 'model-1')

      expect(requestVariables(fetchMock)).to.deep.equal({input: {cmsHubId: 'hub-1', id: 'model-1'}})
    })
  })
})
