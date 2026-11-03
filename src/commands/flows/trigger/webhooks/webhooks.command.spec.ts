import {captureOutput} from '@oclif/test'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import FlowsTriggerWebhooks from './webhooks.command.js'

vi.mock('../../../../lib/credentials.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../lib/credentials.js')>()
  return {
    ...actual,
    getDefaultProfile: vi.fn(async () => 'dev'),
    getProfile: vi.fn(async () => ({
      hubId: 'hub-1',
      token: 'token',
      webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}},
    })),
  }
})

const WEBHOOK_URL = 'https://hooks.example.com/webhook-1'

function rawWebhook(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    cmsHub: {id: 'hub-1'},
    createdDate: '2024-01-01T00:00:00Z',
    id: 'webhook-1',
    label: 'Orders',
    organization: {id: 'org-1'},
    schema: '{}',
    security: {__typename: 'WebhookListenerSecurityNone'},
    updatedDate: '2024-01-02T00:00:00Z',
    url: WEBHOOK_URL,
    ...overrides,
  }
}

function mockFetch(node: null | Record<string, unknown>, webhookStatus: (body: string) => number) {
  const webhookBodies: string[] = []
  const fetchMock = vi.fn(async (url: string, init: {body: string}) => {
    if (url === WEBHOOK_URL) {
      webhookBodies.push(init.body)
      const status = webhookStatus(init.body)
      return new Response(status === 202 ? '' : 'rejected', {status})
    }

    return {json: async () => ({data: {node}}), ok: true, status: 200, statusText: 'OK'}
  })
  vi.stubGlobal('fetch', fetchMock)
  return webhookBodies
}

describe('flows trigger webhooks', () => {
  let dir: string
  let file: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'trigger-webhooks-'))
    file = path.join(dir, 'data.jsonl')
    await writeFile(file, '{"id":1}\n{"id":2}\n')
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await rm(dir, {force: true, recursive: true})
  })

  it('sends every record and prints a summary', async () => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error, stdout} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]),
    )

    expect(error).toBeUndefined()
    expect(bodies.map((body) => JSON.parse(body).id)).toEqual([1, 2])
    expect(stdout).toContain('Succeeded')
    expect(stdout).toContain('Failed')
  })

  it('exits with an error after the summary when any payload fails', async () => {
    mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 2 ? 400 : 202))

    const {error, stdout} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]),
    )

    expect(stdout).toContain('Summary')
    expect(error?.message).toBe('1 of 2 payloads failed')
  })

  it('sends nothing when the webhook is not on the profile hub', async () => {
    const bodies = mockFetch(rawWebhook({cmsHub: {id: 'other-hub'}}), () => 202)

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('does not belong to the hub')
    expect(bodies).toEqual([])
  })

  it('sends nothing when an HMAC webhook has no saved secret', async () => {
    const bodies = mockFetch(
      rawWebhook({
        security: {
          __typename: 'WebhookListenerSecurityHMAC',
          algorithm: 'SHA256',
          digestPrefix: null,
          encoding: 'BASE64',
          header: 'x-sig',
        },
      }),
      () => 202,
    )

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('requires a signing secret')
    expect(bodies).toEqual([])
  })

  it('errors for an unknown saved webhook', async () => {
    mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'nope', '--payloads', file]))

    expect(error?.message).toContain('No saved webhook "nope"')
  })

  it.each(['--max-concurrency', '--match-timeout'])('rejects a %s below 1', async (flag) => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file, flag, '0']),
    )

    expect(error?.message).toContain(flag)
    expect(bodies).toEqual([])
  })

  it('accepts a concurrency limit above the number of payloads', async () => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file, '--max-concurrency', '5']),
    )

    expect(error).toBeUndefined()
    expect(bodies).toHaveLength(2)
  })

  it('errors when the input has no payloads', async () => {
    mockFetch(rawWebhook(), () => 202)
    await writeFile(file, '\n')

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('No payloads found')
  })
})
