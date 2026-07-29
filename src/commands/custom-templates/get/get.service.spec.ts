import {afterEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {fetchCustomTemplate} from './get.service.js'

function mockGraphqlResponse(body: unknown): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => body,
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleTemplate: CustomTemplate = {
  category: 'General Purpose',
  cmsHub: {id: 'hub-123', label: 'Hub label', name: 'hub-name'},
  configuration: {inputFields: [], instructions: null},
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'An example template',
  id: 'tmpl-1',
  imageUrl: null,
  inputSchema: {},
  label: 'My Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

describe('fetchCustomTemplate', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('returns the template when the node exists', async () => {
    mockGraphqlResponse({data: {node: sampleTemplate}})

    const result = await fetchCustomTemplate('token', 'tmpl-1')
    expect(result?.id).to.equal('tmpl-1')
  })

  it('returns undefined when the node is null', async () => {
    mockGraphqlResponse({data: {node: null}})

    const result = await fetchCustomTemplate('token', 'missing')
    expect(result).to.equal(undefined)
  })

  it('returns undefined when the node has no id', async () => {
    mockGraphqlResponse({data: {node: {}}})

    const result = await fetchCustomTemplate('token', 'missing')
    expect(result).to.equal(undefined)
  })

  it('returns undefined for an invalid node id error', async () => {
    mockGraphqlResponse({errors: [{message: 'Invalid node ID "bad-id"'}]})

    const result = await fetchCustomTemplate('token', 'bad-id')
    expect(result).to.equal(undefined)
  })

  it('passes the id as a variable', async () => {
    mockGraphqlResponse({data: {node: sampleTemplate}})

    await fetchCustomTemplate('token', 'tmpl-1')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'tmpl-1'})
  })
})
