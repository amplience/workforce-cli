import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {applyWriteOnlyPlaceholders, fetchExtensionInstancesForExport} from './export.service.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ShallowInstanceStub = {
  extension: {cmsHub: {id: string; userPermissions: string[]}; id: string; visibility: string}
  extensionRelease: {id: string}
  id: string
}

function makeShallowInstance(id: string, userPermissions: string[] = []): ShallowInstanceStub {
  return {
    extension: {cmsHub: {id: 'source-hub-1', userPermissions}, id: `ext-${id}`, visibility: 'PUBLIC'},
    extensionRelease: {id: `rel-${id}`},
    id,
  }
}

function makeFullInstance(id: string, overrides: Partial<ExportedExtensionInstance> = {}): ExportedExtensionInstance {
  return {
    cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
    createdBy: {email: 'user@example.com', id: 'user-1', name: 'User One'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: null,
    env: {},
    extension: {
      cmsHub: {id: 'source-hub-1', userPermissions: ['READ']},
      createdDate: '2025-01-01T00:00:00.000Z',
      description: 'An extension',
      icon: null,
      id: `ext-${id}`,
      label: 'My Extension',
      updatedDate: '2025-06-01T00:00:00.000Z',
      url: null,
      visibility: 'PUBLIC',
    },
    extensionRelease: {
      createdDate: '2025-06-01T00:00:00.000Z',
      deprecated: false,
      draft: false,
      envSchema: {},
      id: `rel-${id}`,
      label: 'v1.0.0',
      latest: true,
      releaseNotes: null,
      updatedDate: '2025-06-01T00:00:00.000Z',
    },
    id,
    label: `Instance ${id}`,
    organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function mockListResponse(instances: ShallowInstanceStub[]): object {
  return {
    data: {
      node: {
        extensionInstances: instances,
      },
    },
  }
}

function mockDetailResponse(instance: ExportedExtensionInstance): object {
  return {
    data: {
      extensionInstance: instance,
    },
  }
}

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

// ---------------------------------------------------------------------------
// Tests — all inside a single top-level suite
// ---------------------------------------------------------------------------

describe('export service', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  describe('applyWriteOnlyPlaceholders', () => {
    it('injects placeholder for writeOnly keys absent from env', () => {
      const result = applyWriteOnlyPlaceholders(
        {ENDPOINT: 'https://example.com'},
        {properties: {API_KEY: {writeOnly: true}, ENDPOINT: {type: 'string'}}},
      )
      expect(result).toEqual({API_KEY: '{{WORKFORCE_CLI_ENV_SECRET:API_KEY}}', ENDPOINT: 'https://example.com'})
    })

    it('does not overwrite a writeOnly key that is already present', () => {
      const result = applyWriteOnlyPlaceholders({API_KEY: 'already-set'}, {properties: {API_KEY: {writeOnly: true}}})
      expect(result).toEqual({API_KEY: 'already-set'})
    })

    it('leaves non-writeOnly keys untouched', () => {
      const result = applyWriteOnlyPlaceholders(
        {ENDPOINT: 'https://example.com'},
        {properties: {ENDPOINT: {type: 'string'}}},
      )
      expect(result).toEqual({ENDPOINT: 'https://example.com'})
    })

    it('returns a copy of env when envSchema has no properties', () => {
      const result = applyWriteOnlyPlaceholders({KEY: 'val'}, {type: 'object'})
      expect(result).toEqual({KEY: 'val'})
    })

    it('returns a copy of env when envSchema is null', () => {
      const result = applyWriteOnlyPlaceholders({KEY: 'val'}, null)
      expect(result).toEqual({KEY: 'val'})
    })

    it('returns empty object when env is null', () => {
      const result = applyWriteOnlyPlaceholders(null, null)
      expect(result).toEqual({})
    })

    it('injects placeholders for multiple writeOnly keys', () => {
      const result = applyWriteOnlyPlaceholders(
        {},
        {properties: {SECRET_A: {writeOnly: true}, SECRET_B: {writeOnly: true}}},
      )
      expect(result).toEqual({
        SECRET_A: '{{WORKFORCE_CLI_ENV_SECRET:SECRET_A}}',
        SECRET_B: '{{WORKFORCE_CLI_ENV_SECRET:SECRET_B}}',
      })
    })
  })

  describe('fetchAllExportedExtensionInstances', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('returns an empty array when the hub has no instances', async () => {
      stubFetch(mockListResponse([]))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')
      expect(result).toEqual([])
    })

    it('uses the with-sourceFiles query when token has READ permission on source hub', async () => {
      const shallow = makeShallowInstance('inst-1', ['READ', 'WRITE'])
      const full = makeFullInstance('inst-1', {
        extensionRelease: {
          ...makeFullInstance('inst-1').extensionRelease,
          sourceFiles: [{content: 'code', path: 'index.js'}],
        },
      })

      const fetchMock = stubFetch(mockListResponse([shallow]), mockDetailResponse(full))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')

      expect(result).toHaveLength(1)
      expect(result[0].extensionRelease.sourceFiles).toEqual([{content: 'code', path: 'index.js'}])

      // Query 2 should include 'WithSourceFiles' in its operation name
      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {query} = JSON.parse(secondInit.body) as {query: string}
      expect(query).toContain('WithSourceFiles')
      expect(query).toContain('sourceFiles')
    })

    it('uses the without-sourceFiles query when token lacks READ permission', async () => {
      const shallow = makeShallowInstance('inst-1', ['WRITE'])
      const full = makeFullInstance('inst-1')

      const fetchMock = stubFetch(mockListResponse([shallow]), mockDetailResponse(full))

      await fetchExtensionInstancesForExport('token', 'hub-123')

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {query} = JSON.parse(secondInit.body) as {query: string}
      expect(query).toContain('WithoutSourceFiles')
      expect(query).not.toContain('sourceFiles')
    })

    it('applies writeOnly placeholders to env', async () => {
      const shallow = makeShallowInstance('inst-1', ['READ'])
      const full = makeFullInstance('inst-1', {
        env: {ENDPOINT: 'https://example.com'},
        extensionRelease: {
          ...makeFullInstance('inst-1').extensionRelease,
          envSchema: {
            properties: {
              API_KEY: {writeOnly: true},
              ENDPOINT: {type: 'string'},
            },
          },
        },
      })

      stubFetch(mockListResponse([shallow]), mockDetailResponse(full))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')

      expect(result[0].env).toEqual({API_KEY: '{{WORKFORCE_CLI_ENV_SECRET:API_KEY}}', ENDPOINT: 'https://example.com'})
    })

    it('fetches multiple instances in batches', async () => {
      const shallowInstances = Array.from({length: 12}, (_, i) => makeShallowInstance(`inst-${i + 1}`, ['READ']))
      const fullInstances = shallowInstances.map(({id}) => makeFullInstance(id))

      stubFetch(mockListResponse(shallowInstances), ...fullInstances.map((inst) => mockDetailResponse(inst)))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')

      expect(result).toHaveLength(12)
      expect(result.map((r) => r.id)).toEqual(shallowInstances.map((s) => s.id))
    })

    it('uses the without-sourceFiles query when includeSourceFiles is false despite READ permission', async () => {
      const shallow = makeShallowInstance('inst-1', ['READ'])
      const full = makeFullInstance('inst-1')

      const fetchMock = stubFetch(mockListResponse([shallow]), mockDetailResponse(full))

      await fetchExtensionInstancesForExport('token', 'hub-123', false)

      const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
      const {query} = JSON.parse(secondInit.body) as {query: string}
      expect(query).toContain('WithoutSourceFiles')
      expect(query).not.toContain('sourceFiles')
    })

    it('passes the hub id to the list query', async () => {
      const fetchMock = stubFetch(mockListResponse([]))

      await fetchExtensionInstancesForExport('token', 'hub-abc')

      const [, firstInit] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(firstInit.body) as {variables: Record<string, unknown>}
      expect(variables).toMatchObject({hubId: 'hub-abc'})
    })

    it('passes the bearer token to each request', async () => {
      const shallow = makeShallowInstance('inst-1', [])
      const full = makeFullInstance('inst-1')

      const fetchMock = stubFetch(mockListResponse([shallow]), mockDetailResponse(full))

      await fetchExtensionInstancesForExport('my-token', 'hub-123')

      for (const call of fetchMock.mock.calls) {
        const [, init] = call as [string, {headers: Record<string, string>}]
        expect(init.headers.authorization).toBe('Bearer my-token')
      }
    })
  })
})
