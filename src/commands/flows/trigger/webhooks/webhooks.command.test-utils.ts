import {captureOutput} from '@oclif/test'
import {mkdtemp, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, vi} from 'vitest'

import FlowsTriggerWebhooks from './webhooks.command.js'

export const WEBHOOK_URL = 'https://hooks.example.com/webhook-1'

export function rawWebhook(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

export function mockFetch(node: null | Record<string, unknown>, webhookStatus: (body: string) => number) {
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

export async function runDirs(stateDir: string): Promise<string[]> {
  const parent = path.join(stateDir, 'trigger', 'dev')
  return (await readdir(parent)).map((name) => path.join(parent, name))
}

export async function withTty(isTTY: boolean, action: () => Promise<void>): Promise<void> {
  const original = process.stderr.isTTY
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: isTTY})
  try {
    await action()
  } finally {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: original})
  }
}

/**
 * A temp directory holding a two-record payload file, with the wait between polls for runs skipped.
 * Every spec of the command registers this itself, since each spec file has its own GraphQL rate limit.
 */
export function useRunFixture() {
  const fixture = {
    dir: '',
    file: '',
    run: (...extra: string[]) =>
      captureOutput(async () =>
        FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', fixture.file, '--state-dir', fixture.stateDir, ...extra]),
      ),
    stateDir: '',
  }
  let pollSpy: ReturnType<typeof vi.spyOn>

  /* eslint-disable mocha/no-top-level-hooks -- called from inside each spec's describe */
  beforeEach(async () => {
    fixture.dir = await mkdtemp(path.join(tmpdir(), 'trigger-webhooks-'))
    fixture.file = path.join(fixture.dir, 'data.jsonl')
    fixture.stateDir = path.join(fixture.dir, 'state')
    await writeFile(fixture.file, '{"id":1}\n{"id":2}\n')
    const realSetTimeout = globalThis.setTimeout
    pollSpy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation(((handler: () => void, ms?: number) =>
        realSetTimeout(handler, ms === 5000 ? 0 : ms)) as unknown as typeof setTimeout)
  })

  afterEach(async () => {
    pollSpy.mockRestore()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    await rm(fixture.dir, {force: true, recursive: true})
  })

  /* eslint-enable mocha/no-top-level-hooks */

  return fixture
}
