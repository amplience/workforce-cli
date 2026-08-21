import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {applyWriteOnlyPlaceholders, fetchExtensionInstancesForExport} from './export.service.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeInstance(id: string, overrides: Partial<ExportedExtensionInstance> = {}): ExportedExtensionInstance {
  return {
    cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: null,
    env: {},
    extension: {
      cmsHub: {id: 'source-hub-1', userPermissions: ['READ']},
      id: `ext-${id}`,
    },
    extensionRelease: {
      envSchema: {},
      id: `rel-${id}`,
    },
    id,
    label: `Instance ${id}`,
    organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function mockListResponse(instances: ExportedExtensionInstance[]): object {
  return {
    data: {
      node: {
        extensionInstances: instances,
      },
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

  describe('fetchExtensionInstancesForExport', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('returns an empty array when the hub has no instances', async () => {
      stubFetch(mockListResponse([]))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')
      expect(result).toEqual([])
    })

    it('applies writeOnly placeholders to env', async () => {
      const instance = makeInstance('inst-1', {
        env: {ENDPOINT: 'https://example.com'},
        extensionRelease: {
          ...makeInstance('inst-1').extensionRelease,
          envSchema: {
            properties: {
              API_KEY: {writeOnly: true},
              ENDPOINT: {type: 'string'},
            },
          },
        },
      })

      stubFetch(mockListResponse([instance]))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')

      expect(result[0].env).toEqual({API_KEY: '{{WORKFORCE_CLI_ENV_SECRET:API_KEY}}', ENDPOINT: 'https://example.com'})
    })

    it('returns every instance on the hub', async () => {
      const instances = Array.from({length: 12}, (_, i) => makeInstance(`inst-${i + 1}`))

      stubFetch(mockListResponse(instances))

      const result = await fetchExtensionInstancesForExport('token', 'hub-123')

      expect(result).toHaveLength(12)
      expect(result.map((r) => r.id)).toEqual(instances.map((s) => s.id))
    })

    it('passes the hub id to the list query', async () => {
      const fetchMock = stubFetch(mockListResponse([]))

      await fetchExtensionInstancesForExport('token', 'hub-abc')

      const [, firstInit] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(firstInit.body) as {variables: Record<string, unknown>}
      expect(variables).toMatchObject({hubId: 'hub-abc'})
    })

    it('passes the bearer token to the request', async () => {
      const fetchMock = stubFetch(mockListResponse([makeInstance('inst-1')]))

      await fetchExtensionInstancesForExport('my-token', 'hub-123')

      for (const call of fetchMock.mock.calls) {
        const [, init] = call as [string, {headers: Record<string, string>}]
        expect(init.headers.authorization).toBe('Bearer my-token')
      }
    })
  })
})
