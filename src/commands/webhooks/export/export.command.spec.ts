import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExportedWebhookListener} from '../../../types/webhooks.js'

import WebhooksExport from './export.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

type Page = {
  endCursor?: null | string
  hasNextPage?: boolean
  webhooks: Record<string, unknown>[]
}

function mockPages(pages: Page[]): void {
  const fetchMock = vi.fn()
  for (const page of pages) {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({
        data: {
          node: {
            webhookListeners: {
              edges: page.webhooks.map((webhook) => ({node: webhook})),
              pageInfo: {
                endCursor: page.endCursor ?? null,
                hasNextPage: page.hasNextPage ?? false,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
}

function makeRawWebhook(id: string, security?: Record<string, unknown>) {
  return {
    cmsHub: {id: 'hub-123'},
    createdDate: '2026-01-01T00:00:00.000Z',
    id,
    label: `Webhook ${id}`,
    organization: {id: 'org-1'},
    schema: '{"type":"object"}',
    security: security ?? {__typename: 'WebhookListenerSecurityNone'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    url: 'https://hooks.example.com/wh-1',
  }
}

describe('webhooks export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => WebhooksExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => WebhooksExport.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('paginates through all webhooks', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([
      {endCursor: 'cursor-1', hasNextPage: true, webhooks: [makeRawWebhook('wh-1')]},
      {webhooks: [makeRawWebhook('wh-2')]},
    ])

    const {result} = await captureOutput<ExportedWebhookListener[]>(async () => WebhooksExport.run([]))

    expect(result?.map((webhook) => webhook.id)).to.deep.equal(['wh-1', 'wh-2'])

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
    const {variables} = JSON.parse(secondInit.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1'})
  })

  it('replaces the write-only HMAC secret with a placeholder', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([
      {
        webhooks: [
          makeRawWebhook('wh-1', {
            __typename: 'WebhookListenerSecurityHMAC',
            algorithm: 'SHA256',
            digestPrefix: null,
            encoding: 'HEX',
            header: 'X-Signature',
          }),
        ],
      },
    ])

    const {result} = await captureOutput<ExportedWebhookListener[]>(async () => WebhooksExport.run([]))

    expect(result?.[0].security).to.deep.equal({
      algorithm: 'SHA256',
      digestPrefix: null,
      encoding: 'HEX',
      header: 'X-Signature',
      secret: '{{WORKFORCE_CLI:WEBHOOKS:Webhook wh-1:SECRET}}',
      type: 'hmac',
    })
  })

  it('outputs newline-delimited JSON by default', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{webhooks: [makeRawWebhook('wh-1'), makeRawWebhook('wh-2')]}])

    const {stdout} = await captureOutput(async () => WebhooksExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect((JSON.parse(lines[0]) as ExportedWebhookListener).id).to.equal('wh-1')
    expect((JSON.parse(lines[1]) as ExportedWebhookListener).id).to.equal('wh-2')
  })

  it('outputs a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{webhooks: [makeRawWebhook('wh-1'), makeRawWebhook('wh-2')]}])

    const {stdout} = await captureOutput(async () => WebhooksExport.run(['--format', 'json']))

    const parsed = JSON.parse(stdout) as ExportedWebhookListener[]
    expect(parsed.map((webhook) => webhook.id)).to.deep.equal(['wh-1', 'wh-2'])
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{webhooks: [makeRawWebhook('wh-1')]}])

    const {result} = await captureOutput<ExportedWebhookListener[]>(async () => WebhooksExport.run(['--json']))

    expect(result?.map((webhook) => webhook.id)).to.deep.equal(['wh-1'])
  })
})
