import {afterEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {fetchCustomTemplatesForExport} from './export.service.js'

function mockListResponse(templates: CustomTemplate[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({data: {node: {contentGenerationBriefTemplates: templates}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function template(overrides: Partial<CustomTemplate> & {id: string}): CustomTemplate {
  return {
    category: 'General Purpose',
    cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
    configuration: {inputFields: [], instructions: null},
    createdDate: '2026-01-01T00:00:00.000Z',
    defaultModel: {id: 'model-1', label: 'GPT'},
    description: 'A template',
    imageUrl: null,
    inputSchema: {},
    label: overrides.id,
    outputSchema: {},
    roles: [],
    status: 'PUBLISHED',
    ...overrides,
  }
}

describe('fetchCustomTemplatesForExport', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('returns only hub-specific templates, excluding global and other-hub templates', async () => {
    const hubTemplate = template({id: 'hub-tmpl'})
    const globalTemplate = template({cmsHub: null, id: 'global-tmpl'})
    const otherHubTemplate = template({cmsHub: {id: 'hub-999', label: 'Other', name: 'other'}, id: 'other-tmpl'})

    mockListResponse([hubTemplate, globalTemplate, otherHubTemplate])

    const result = await fetchCustomTemplatesForExport('token', 'hub-123')

    expect(result).to.deep.equal([hubTemplate])
  })

  it('returns an empty array when the hub has only global templates', async () => {
    mockListResponse([template({cmsHub: null, id: 'global-tmpl'})])

    const result = await fetchCustomTemplatesForExport('token', 'hub-123')

    expect(result).to.deep.equal([])
  })

  it('passes the hubId to the API', async () => {
    mockListResponse([])

    await fetchCustomTemplatesForExport('token', 'hub-123')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({hubId: 'hub-123'})
  })
})
