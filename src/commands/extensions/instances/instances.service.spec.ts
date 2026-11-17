import {afterEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../types/extensions.js'

import {createExtensionInstance, fetchExtensionInstances, toEnv, updateExtensionInstance} from './instances.service.js'

function stubFetch(response: object): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue({
    json: async () => response,
    ok: true,
    status: 200,
    statusText: 'OK',
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestBody(fetchMock: ReturnType<typeof vi.fn>): {query: string; variables: Record<string, unknown>} {
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  return JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
}

const baseInstance: ExtensionInstance = {
  cmsHub: {id: 'hub-1', label: 'My Hub', name: 'my-hub'},
  createdBy: {id: 'user-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: null,
  env: {},
  extension: {cmsHub: {id: 'hub-1', userPermissions: ['READ']}, id: 'ext-1', label: 'My Extension'},
  extensionRelease: {envSchema: {}, id: 'rel-1', label: 'v1.0.0'},
  id: 'inst-1',
  label: 'My Instance',
  organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('instances service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('toEnv', () => {
    it('parses a valid JSON object', () => {
      expect(toEnv('{"key":"value"}')).to.deep.equal({key: 'value'})
    })

    it('parses a valid JSON array', () => {
      expect(toEnv('[1,2,3]')).to.deep.equal([1, 2, 3])
    })

    it('parses a JSON null literal', () => {
      expect(toEnv('null')).toBeNull()
    })

    it('returns null for invalid JSON', () => {
      expect(toEnv('not json')).toBeNull()
    })

    it('returns null for an empty string', () => {
      expect(toEnv('')).toBeNull()
    })
  })

  describe('fetchExtensionInstances', () => {
    it('returns all instances from the response', async () => {
      stubFetch({data: {node: {extensionInstances: [baseInstance]}}})

      const result = await fetchExtensionInstances('token', 'hub-1')

      expect(result).to.deep.equal([baseInstance])
    })

    it('returns an empty array when node is missing', async () => {
      stubFetch({data: {node: null}})

      const result = await fetchExtensionInstances('token', 'hub-1')

      expect(result).to.deep.equal([])
    })

    it('returns an empty array when extensionInstances is missing', async () => {
      stubFetch({data: {node: {}}})

      const result = await fetchExtensionInstances('token', 'hub-1')

      expect(result).to.deep.equal([])
    })

    it('sends the hubId variable', async () => {
      const fetchMock = stubFetch({data: {node: {extensionInstances: []}}})

      await fetchExtensionInstances('token', 'hub-1')

      expect(requestBody(fetchMock).variables).to.deep.equal({hubId: 'hub-1'})
    })
  })

  describe('createExtensionInstance', () => {
    it('returns the created instance', async () => {
      stubFetch({data: {createExtensionInstance: baseInstance}})

      const result = await createExtensionInstance('token', {
        cmsHubId: 'hub-1',
        env: {},
        extensionId: 'ext-1',
        label: 'My Instance',
      })

      expect(result).to.deep.equal(baseInstance)
    })

    it('sends required fields and omits optional fields when not provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionInstance: baseInstance}})

      await createExtensionInstance('token', {
        cmsHubId: 'hub-1',
        env: {API_KEY: 'abc'},
        extensionId: 'ext-1',
        label: 'My Instance',
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        cmsHubId: 'hub-1',
        env: {API_KEY: 'abc'},
        extensionId: 'ext-1',
        label: 'My Instance',
      })
    })

    it('includes optional fields in variables when provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionInstance: baseInstance}})

      await createExtensionInstance('token', {
        cmsHubId: 'hub-1',
        description: 'A description',
        env: {},
        extensionId: 'ext-1',
        extensionReleaseId: 'rel-1',
        label: 'My Instance',
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        cmsHubId: 'hub-1',
        description: 'A description',
        env: {},
        extensionId: 'ext-1',
        extensionReleaseId: 'rel-1',
        label: 'My Instance',
      })
    })

    it('includes optional field definitions in the mutation only when provided', async () => {
      const fetchMock = stubFetch({data: {createExtensionInstance: baseInstance}})

      await createExtensionInstance('token', {
        cmsHubId: 'hub-1',
        description: 'A description',
        env: {},
        extensionId: 'ext-1',
        label: 'My Instance',
      })

      const {query} = requestBody(fetchMock)
      expect(query).toContain('$description: String')
      expect(query).not.toContain('$extensionReleaseId')
    })
  })

  describe('updateExtensionInstance', () => {
    it('returns the updated instance', async () => {
      const updated: ExtensionInstance = {...baseInstance, label: 'Updated Instance'}
      stubFetch({data: {updateExtensionInstance: updated}})

      const result = await updateExtensionInstance('token', {id: 'inst-1', label: 'Updated Instance'})

      expect(result).to.deep.equal(updated)
    })

    it('sends only the id when no optional fields are provided', async () => {
      const fetchMock = stubFetch({data: {updateExtensionInstance: baseInstance}})

      await updateExtensionInstance('token', {id: 'inst-1'})

      expect(requestBody(fetchMock).variables).to.deep.equal({id: 'inst-1'})
    })

    it('sends only the provided optional fields', async () => {
      const fetchMock = stubFetch({data: {updateExtensionInstance: baseInstance}})

      await updateExtensionInstance('token', {env: {NEW_KEY: 'val'}, id: 'inst-1'})

      expect(requestBody(fetchMock).variables).to.deep.equal({env: {NEW_KEY: 'val'}, id: 'inst-1'})
    })

    it('includes only provided field definitions in the mutation', async () => {
      const fetchMock = stubFetch({data: {updateExtensionInstance: baseInstance}})

      await updateExtensionInstance('token', {id: 'inst-1', label: 'New Label'})

      const {query} = requestBody(fetchMock)
      expect(query).toContain('$label: String')
      expect(query).not.toContain('$description')
      expect(query).not.toContain('$env')
      expect(query).not.toContain('$extensionReleaseId')
    })

    it('sends all optional fields when all are provided', async () => {
      const fetchMock = stubFetch({data: {updateExtensionInstance: baseInstance}})

      await updateExtensionInstance('token', {
        description: 'Updated desc',
        env: {KEY: 'val'},
        extensionReleaseId: 'rel-2',
        id: 'inst-1',
        label: 'Updated Label',
      })

      expect(requestBody(fetchMock).variables).to.deep.equal({
        description: 'Updated desc',
        env: {KEY: 'val'},
        extensionReleaseId: 'rel-2',
        id: 'inst-1',
        label: 'Updated Label',
      })
    })
  })
})
