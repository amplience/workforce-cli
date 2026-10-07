import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {input, password, select} from '../../../../lib/prompts.js'
import ProfilesWebhooksAdd from './add.command.js'

vi.mock('../../../../lib/prompts.js', () => ({
  input: vi.fn(),
  password: vi.fn(),
  select: vi.fn(),
}))

const inputMock = vi.mocked(input)
const passwordMock = vi.mocked(password)
const selectMock = vi.mocked(select)

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn()}
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

function mockWebhookLookup(node: null | Record<string, unknown>): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({data: {node}}),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const rawWebhook = {
  cmsHub: {id: 'hub-1'},
  createdDate: '2024-01-01T00:00:00Z',
  id: 'webhook-1',
  label: 'Orders',
  organization: {id: 'org-1'},
  schema: '{}',
  security: {__typename: 'WebhookListenerSecurityNone'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://hooks.example.com/webhook-1',
}

describe('profiles webhooks add', () => {
  let store: string | undefined

  beforeEach(() => {
    mockWebhookLookup(rawWebhook)
    readFileMock.mockImplementation(async () => {
      if (store === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return store
    })
    writeFileMock.mockImplementation(async (_path, data) => {
      store = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    store = undefined
  })

  it('adds a webhook with the default limits', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})

    const {stdout} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1']))

    expect(stdout).toBe('Webhook "orders" added to profile "dev"\n')
    expect(JSON.parse(store!)).toEqual({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-1',
          token: 'token',
          webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}},
        },
      },
    })
  })

  it('stores an explicitly supplied secret and limits', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})

    await captureOutput(async () =>
      ProfilesWebhooksAdd.run([
        '--name',
        'orders',
        '--id',
        'webhook-1',
        '--secret',
        'secret',
        '--max-concurrency',
        '5',
        '--limit-per-hour',
        '50',
      ]),
    )

    expect(JSON.parse(store!).profiles.dev.webhooks.orders).toEqual({
      id: 'webhook-1',
      limitPerHour: 50,
      maxConcurrency: 5,
      secret: 'secret',
    })
  })

  it('rejects a duplicate webhook name', async () => {
    store = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-1',
          token: 'token',
          webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}},
        },
      },
    })

    const {error} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-2']))

    expect(error?.message).toContain('Webhook "orders" already exists')
  })

  it('throws and does not save when the webhook belongs to a different hub', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
    mockWebhookLookup({...rawWebhook, cmsHub: {id: 'other-hub'}})

    const {error} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1']))

    expect(error?.message).toContain('does not belong to the hub assigned to profile "dev"')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('throws and does not save when the webhook does not exist', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
    mockWebhookLookup(null)

    const {error} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'missing']))

    expect(error?.message).toContain('No webhook found with id "missing"')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  describe('when the webhook uses HMAC security', () => {
    const hmacWebhook = {
      ...rawWebhook,
      security: {
        __typename: 'WebhookListenerSecurityHMAC',
        algorithm: 'SHA256',
        digestPrefix: null,
        encoding: 'HEX',
        header: 'X-Signature',
      },
    }

    beforeEach(() => {
      store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
      mockWebhookLookup(hmacWebhook)
    })

    it('prompts for the secret when --secret is not provided', async () => {
      passwordMock.mockResolvedValueOnce('prompted-secret')

      await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1']))

      expect(passwordMock).toHaveBeenCalledTimes(1)
      expect(JSON.parse(store!).profiles.dev.webhooks.orders.secret).toBe('prompted-secret')
    })

    it('does not prompt when --secret is provided', async () => {
      await captureOutput(async () =>
        ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1', '--secret', 'flag-secret']),
      )

      expect(passwordMock).not.toHaveBeenCalled()
      expect(JSON.parse(store!).profiles.dev.webhooks.orders.secret).toBe('flag-secret')
    })
  })

  it('does not prompt for a secret when the webhook has no security', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})

    await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1']))

    expect(passwordMock).not.toHaveBeenCalled()
    expect(JSON.parse(store!).profiles.dev.webhooks.orders).not.toHaveProperty('secret')
  })

  it('prompts for the name when --name is not provided', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
    inputMock.mockResolvedValueOnce('orders')

    await captureOutput(async () => ProfilesWebhooksAdd.run(['--id', 'webhook-1']))

    expect(inputMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(store!).profiles.dev.webhooks.orders.id).toBe('webhook-1')
  })

  it('prompts to select a webhook by label when --id is not provided', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
    const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}
      const data = query.includes('ListWebhookListeners')
        ? {
            node: {
              webhookListeners: {
                edges: [{node: rawWebhook}, {node: {...rawWebhook, id: 'webhook-2', label: 'Refunds'}}],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          }
        : {node: rawWebhook}
      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    })
    vi.stubGlobal('fetch', fetchMock)
    selectMock.mockResolvedValueOnce('webhook-1')

    await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders']))

    expect(selectMock).toHaveBeenCalledWith({
      choices: [
        {name: 'Orders', value: 'webhook-1'},
        {name: 'Refunds', value: 'webhook-2'},
      ],
      message: 'Select a webhook',
    })
    expect(JSON.parse(store!).profiles.dev.webhooks.orders.id).toBe('webhook-1')
  })

  it('errors when --id is not provided and the hub has no webhooks', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'token'}}})
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          data: {
            node: {
              webhookListeners: {
                edges: [],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      })),
    )

    const {error} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders']))

    expect(error?.message).toContain('No webhooks found')
    expect(selectMock).not.toHaveBeenCalled()
  })
})
