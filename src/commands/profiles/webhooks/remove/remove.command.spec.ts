import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../../lib/prompts.js'
import ProfilesWebhooksRemove from './remove.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../../lib/prompts.js', () => ({confirm: vi.fn()}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)

describe('profiles webhooks remove', () => {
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

  it('confirms before removing a webhook', async () => {
    store = JSON.stringify({
      default: 'dev',
      profiles: {dev: {token: 'token', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100}}}},
    })
    confirmMock.mockResolvedValue(true)

    const {stdout} = await captureOutput(async () => ProfilesWebhooksRemove.run(['--name', 'orders']))

    expect(stdout).toBe('Webhook "orders" removed from profile "dev"\n')
    expect(confirmMock).toHaveBeenCalledWith({default: false, message: 'Remove webhook "orders" from profile "dev"?'})
    expect(JSON.parse(store!).profiles.dev.webhooks).toEqual({})
  })

  it('skips confirmation with --force', async () => {
    store = JSON.stringify({
      default: 'dev',
      profiles: {dev: {token: 'token', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100}}}},
    })

    await captureOutput(async () => ProfilesWebhooksRemove.run(['--name', 'orders', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(JSON.parse(store!).profiles.dev.webhooks).toEqual({})
  })

  it('errors without prompting when not interactive and --force is omitted', async () => {
    store = JSON.stringify({
      default: 'dev',
      profiles: {dev: {token: 'token', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100}}}},
    })
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})

    const {error} = await captureOutput(async () => ProfilesWebhooksRemove.run(['--name', 'orders']))

    expect(error?.message).toContain('re-run with --force')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(JSON.parse(store!).profiles.dev.webhooks).toHaveProperty('orders')
  })
})
