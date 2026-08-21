import {afterEach, describe, expect, it, vi} from 'vitest'

import type {WebhookListener} from '../../types/webhooks.js'
import type {RawWebhookListener} from './webhooks.service.js'

import {
  createWebhookListener,
  deleteWebhookListener,
  fetchAllWebhookListeners,
  fetchAllWebhookListenersForExport,
  fetchWebhookListeners,
  isPlaceholderSecret,
  normalizeSecurity,
  normalizeWebhookListener,
  updateWebhookListener,
} from './webhooks.service.js'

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

function lastRequestVariables(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
  return variables
}

function nthRequestVariables(fetchMock: ReturnType<typeof vi.fn>, n: number): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[n] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
  return variables
}

const baseRawWebhookHmac: RawWebhookListener = {
  cmsHub: {id: 'hub-1'},
  createdDate: '2024-01-01T00:00:00Z',
  id: 'wh-1',
  label: 'My Webhook',
  organization: {id: 'org-1'},
  schema: 'https://example.com/schema.json',
  security: {
    __typename: 'WebhookListenerSecurityHMAC',
    algorithm: 'SHA256',
    digestPrefix: null,
    encoding: 'HEX',
    header: 'X-Signature',
  },
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com/webhook',
}

const baseRawWebhookNone: RawWebhookListener = {
  ...baseRawWebhookHmac,
  id: 'wh-2',
  label: 'Unauthenticated Webhook',
  security: {__typename: 'WebhookListenerSecurityNone'},
}

const baseWebhookHmac: WebhookListener = {
  cmsHub: {id: 'hub-1'},
  createdDate: '2024-01-01T00:00:00Z',
  id: 'wh-1',
  label: 'My Webhook',
  organization: {id: 'org-1'},
  schema: 'https://example.com/schema.json',
  security: {
    algorithm: 'SHA256',
    digestPrefix: null,
    encoding: 'HEX',
    header: 'X-Signature',
    type: 'hmac',
  },
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com/webhook',
}

const baseWebhookNone: WebhookListener = {
  ...baseWebhookHmac,
  id: 'wh-2',
  label: 'Unauthenticated Webhook',
  security: {type: 'none'},
}

function makePageResponse(
  webhooks: RawWebhookListener[],
  pageInfo: {endCursor?: null | string; hasNextPage?: boolean; hasPreviousPage?: boolean; startCursor?: null | string},
) {
  return {
    data: {
      node: {
        webhookListeners: {
          edges: webhooks.map((node) => ({node})),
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

describe('webhooks service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('normalizeSecurity', () => {
    it('converts HMAC security from __typename to type discriminant', () => {
      const result = normalizeSecurity({
        __typename: 'WebhookListenerSecurityHMAC',
        algorithm: 'SHA256',
        digestPrefix: null,
        encoding: 'HEX',
        header: 'X-Signature',
      })

      expect(result).to.deep.equal({
        algorithm: 'SHA256',
        digestPrefix: null,
        encoding: 'HEX',
        header: 'X-Signature',
        type: 'hmac',
      })
    })

    it('converts None security', () => {
      expect(normalizeSecurity({__typename: 'WebhookListenerSecurityNone'})).to.deep.equal({type: 'none'})
    })

    it('preserves digestPrefix when set', () => {
      const result = normalizeSecurity({
        __typename: 'WebhookListenerSecurityHMAC',
        algorithm: 'SHA1',
        digestPrefix: 'sha1=',
        encoding: 'HEX',
        header: 'X-Hub-Signature',
      })

      expect(result).to.have.property('digestPrefix', 'sha1=')
    })
  })

  describe('normalizeWebhookListener', () => {
    it('normalizes a webhook with HMAC security', () => {
      expect(normalizeWebhookListener(baseRawWebhookHmac)).to.deep.equal(baseWebhookHmac)
    })

    it('normalizes a webhook with None security', () => {
      expect(normalizeWebhookListener(baseRawWebhookNone)).to.deep.equal(baseWebhookNone)
    })
  })

  describe('fetchWebhookListeners', () => {
    it('returns normalized webhooks and pageInfo', async () => {
      stubFetch(makePageResponse([baseRawWebhookHmac], {hasNextPage: false}))

      const result = await fetchWebhookListeners('token', 'hub-1')

      expect(result.webhookListeners).to.deep.equal([baseWebhookHmac])
      expect(result.pageInfo.hasNextPage).toBe(false)
    })

    it('returns empty webhooks and default pageInfo when node is missing', async () => {
      stubFetch({data: {node: null}})

      const result = await fetchWebhookListeners('token', 'hub-1')

      expect(result.webhookListeners).to.deep.equal([])
      expect(result.pageInfo).to.deep.equal({
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
      })
    })

    it('sends the hubId and pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchWebhookListeners('token', 'hub-1', {after: 'cursor-a', first: 10})

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        after: 'cursor-a',
        before: null,
        first: 10,
        hubId: 'hub-1',
        last: null,
      })
    })

    it('sends null for omitted pagination variables', async () => {
      const fetchMock = stubFetch(makePageResponse([], {hasNextPage: false}))

      await fetchWebhookListeners('token', 'hub-1')

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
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
            webhookListeners: {
              edges: [{node: baseRawWebhookHmac}, {node: null}, {node: undefined}],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })

      const result = await fetchWebhookListeners('token', 'hub-1')

      expect(result.webhookListeners).to.deep.equal([baseWebhookHmac])
    })
  })

  describe('createWebhookListener', () => {
    it('returns the created webhook with HMAC security', async () => {
      stubFetch({data: {createWebhookListener: baseRawWebhookHmac}})

      const result = await createWebhookListener('token', {
        cmsHubId: 'hub-1',
        label: 'My Webhook',
        schema: 'https://example.com/schema.json',
        security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret: 'my-secret', type: 'hmac'},
      })

      expect(result).to.deep.equal(baseWebhookHmac)
    })

    it('returns the created webhook with None security', async () => {
      stubFetch({data: {createWebhookListener: baseRawWebhookNone}})

      const result = await createWebhookListener('token', {
        cmsHubId: 'hub-1',
        label: 'Unauthenticated Webhook',
        schema: 'https://example.com/schema.json',
        security: {type: 'none'},
      })

      expect(result).to.deep.equal(baseWebhookNone)
    })

    it('sends HMAC security as {hmac: {...}}', async () => {
      const fetchMock = stubFetch({data: {createWebhookListener: baseRawWebhookHmac}})

      await createWebhookListener('token', {
        cmsHubId: 'hub-1',
        label: 'My Webhook',
        schema: 'https://example.com/schema.json',
        security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret: 'my-secret', type: 'hmac'},
      })

      expect(lastRequestVariables(fetchMock)).to.deep.equal({
        cmsHubId: 'hub-1',
        label: 'My Webhook',
        schema: 'https://example.com/schema.json',
        security: {hmac: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret: 'my-secret'}},
      })
    })

    it('sends None security as {none: {dangerouslyAllowUnauthenticated: true}}', async () => {
      const fetchMock = stubFetch({data: {createWebhookListener: baseRawWebhookNone}})

      await createWebhookListener('token', {
        cmsHubId: 'hub-1',
        label: 'Unauthenticated Webhook',
        schema: 'https://example.com/schema.json',
        security: {type: 'none'},
      })

      expect(lastRequestVariables(fetchMock)).to.deep.include({
        security: {none: {dangerouslyAllowUnauthenticated: true}},
      })
    })
  })

  describe('updateWebhookListener', () => {
    it('returns the updated webhook', async () => {
      const updated: RawWebhookListener = {...baseRawWebhookHmac, label: 'Updated Webhook'}
      stubFetch({data: {updateWebhookListener: updated}})

      const result = await updateWebhookListener('token', {id: 'wh-1', label: 'Updated Webhook'})

      expect(result).to.deep.equal({...baseWebhookHmac, label: 'Updated Webhook'})
    })

    it('sends only the provided optional fields as variables', async () => {
      const fetchMock = stubFetch({data: {updateWebhookListener: baseRawWebhookHmac}})

      await updateWebhookListener('token', {id: 'wh-1', label: 'New Label'})

      expect(lastRequestVariables(fetchMock)).to.deep.equal({id: 'wh-1', label: 'New Label'})
    })

    it('includes only the provided fields in the mutation variable definitions', async () => {
      const fetchMock = stubFetch({data: {updateWebhookListener: baseRawWebhookHmac}})

      await updateWebhookListener('token', {id: 'wh-1', schema: 'https://example.com/new-schema.json'})

      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {query} = JSON.parse(init.body) as {query: string}
      expect(query).toContain('$schema: String')
      expect(query).not.toContain('$label')
      expect(query).not.toContain('$security')
    })

    it('sends None security as {none: {dangerouslyAllowUnauthenticated: true}}', async () => {
      const fetchMock = stubFetch({data: {updateWebhookListener: baseRawWebhookNone}})

      await updateWebhookListener('token', {id: 'wh-1', security: {type: 'none'}})

      expect(lastRequestVariables(fetchMock)).to.deep.include({
        security: {none: {dangerouslyAllowUnauthenticated: true}},
      })
    })

    it('sends only the provided HMAC fields in the security update', async () => {
      const fetchMock = stubFetch({data: {updateWebhookListener: baseRawWebhookHmac}})

      await updateWebhookListener('token', {id: 'wh-1', security: {header: 'X-New-Sig', type: 'hmac'}})

      const vars = lastRequestVariables(fetchMock)
      expect(vars.security).to.deep.equal({hmac: {header: 'X-New-Sig'}})
    })

    it('sends all provided HMAC fields when all are supplied', async () => {
      const fetchMock = stubFetch({data: {updateWebhookListener: baseRawWebhookHmac}})

      await updateWebhookListener('token', {
        id: 'wh-1',
        security: {algorithm: 'SHA512', encoding: 'BASE64', header: 'X-Sig', secret: 'new-secret', type: 'hmac'},
      })

      const vars = lastRequestVariables(fetchMock)
      expect(vars.security).to.deep.equal({
        hmac: {algorithm: 'SHA512', encoding: 'BASE64', header: 'X-Sig', secret: 'new-secret'},
      })
    })
  })

  describe('deleteWebhookListener', () => {
    it('returns true when the API confirms deletion', async () => {
      stubFetch({data: {deleteWebhookListener: true}})

      expect(await deleteWebhookListener('token', 'wh-1')).toBe(true)
    })

    it('returns false when the API returns no value', async () => {
      stubFetch({data: {}})

      expect(await deleteWebhookListener('token', 'wh-1')).toBe(false)
    })

    it('sends the webhook id as a variable', async () => {
      const fetchMock = stubFetch({data: {deleteWebhookListener: true}})

      await deleteWebhookListener('token', 'wh-1')

      expect(lastRequestVariables(fetchMock)).to.deep.equal({id: 'wh-1'})
    })
  })

  describe('isPlaceholderSecret', () => {
    it('returns true for a valid placeholder', () => {
      expect(isPlaceholderSecret('{{WORKFORCE_CLI_WEBHOOK_SECRET:My Webhook}}')).toBe(true)
    })

    it('returns false for a real secret', () => {
      expect(isPlaceholderSecret('my-real-secret')).toBe(false)
    })

    it('returns false when the string only starts with the prefix but has no closing braces', () => {
      expect(isPlaceholderSecret('{{WORKFORCE_CLI_WEBHOOK_SECRET:My Webhook')).toBe(false)
    })

    it('returns false for an empty string', () => {
      expect(isPlaceholderSecret('')).toBe(false)
    })
  })

  describe('fetchAllWebhookListeners', () => {
    it('returns all webhooks from a single page', async () => {
      stubFetch(makePageResponse([baseRawWebhookHmac], {hasNextPage: false}))

      const result = await fetchAllWebhookListeners('token', 'hub-1')

      expect(result).to.deep.equal([baseWebhookHmac])
    })

    it('fetches subsequent pages until hasNextPage is false', async () => {
      stubFetch(
        makePageResponse([baseRawWebhookHmac], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([baseRawWebhookNone], {endCursor: null, hasNextPage: false}),
      )

      const result = await fetchAllWebhookListeners('token', 'hub-1')

      expect(result).to.deep.equal([baseWebhookHmac, baseWebhookNone])
    })

    it('stops when endCursor is null even if hasNextPage is true', async () => {
      stubFetch(makePageResponse([baseRawWebhookHmac], {endCursor: null, hasNextPage: true}))

      const result = await fetchAllWebhookListeners('token', 'hub-1')

      expect(result).to.deep.equal([baseWebhookHmac])
    })

    it('passes the cursor from the previous page as after on the next request', async () => {
      const fetchMock = stubFetch(
        makePageResponse([baseRawWebhookHmac], {endCursor: 'cursor-1', hasNextPage: true}),
        makePageResponse([baseRawWebhookNone], {endCursor: null, hasNextPage: false}),
      )

      await fetchAllWebhookListeners('token', 'hub-1')

      expect(nthRequestVariables(fetchMock, 1)).to.include({after: 'cursor-1'})
    })
  })

  describe('fetchAllWebhookListenersForExport', () => {
    it('adds a placeholder secret to HMAC webhook security', async () => {
      stubFetch(makePageResponse([baseRawWebhookHmac], {hasNextPage: false}))

      const result = await fetchAllWebhookListenersForExport('token', 'hub-1')

      expect(result[0].security).to.deep.equal({
        algorithm: 'SHA256',
        digestPrefix: null,
        encoding: 'HEX',
        header: 'X-Signature',
        secret: '{{WORKFORCE_CLI_WEBHOOK_SECRET:My Webhook}}',
        type: 'hmac',
      })
    })

    it('uses the webhook label in the placeholder', async () => {
      const raw: RawWebhookListener = {...baseRawWebhookHmac, label: 'Order Events'}
      stubFetch(makePageResponse([raw], {hasNextPage: false}))

      const result = await fetchAllWebhookListenersForExport('token', 'hub-1')

      const [{security}] = result
      expect(security.type === 'hmac' && security.secret).toBe('{{WORKFORCE_CLI_WEBHOOK_SECRET:Order Events}}')
    })

    it('leaves None security unchanged', async () => {
      stubFetch(makePageResponse([baseRawWebhookNone], {hasNextPage: false}))

      const result = await fetchAllWebhookListenersForExport('token', 'hub-1')

      expect(result[0].security).to.deep.equal({type: 'none'})
    })
  })
})
