import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ProfilesWebhooksAdd from './add.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn()}
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

describe('profiles webhooks add', () => {
  let store: string | undefined

  beforeEach(() => {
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
    store = undefined
  })

  it('adds a webhook with the default limits', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {token: 'token'}}})

    const {stdout} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-1']))

    expect(stdout).toBe('Webhook "orders" added to profile "dev"\n')
    expect(JSON.parse(store!)).toEqual({
      default: 'dev',
      profiles: {
        dev: {
          token: 'token',
          webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}},
        },
      },
    })
  })

  it('stores an explicitly supplied secret and limits', async () => {
    store = JSON.stringify({default: 'dev', profiles: {dev: {token: 'token'}}})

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
      profiles: {dev: {token: 'token', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}}}},
    })

    const {error} = await captureOutput(async () => ProfilesWebhooksAdd.run(['--name', 'orders', '--id', 'webhook-2']))

    expect(error?.message).toContain('Webhook "orders" already exists')
  })
})
