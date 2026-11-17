import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExportedWebhookListener} from '../../../types/webhooks.js'

import {input} from '../../../lib/prompts.js'
import WebhooksGet from './get.command.js'

vi.mock('../../../lib/prompts.js', () => ({
  input: vi.fn(),
}))

const inputMock = vi.mocked(input)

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

function mockWebhook(webhook: null | Record<string, unknown>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: webhook,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const rawWebhook = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  id: 'wh-1',
  label: 'My webhook',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {
    __typename: 'WebhookListenerSecurityHMAC',
    algorithm: 'SHA256',
    digestPrefix: null,
    encoding: 'HEX',
    header: 'X-Amplience-Signature',
  },
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://hooks.example.com/wh-1',
}

describe('webhooks get', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    // Render the table wide enough that cell values are not wrapped.
    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => WebhooksGet.run(['--id', 'wh-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets a webhook and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockWebhook(rawWebhook)

    const {stdout} = await captureOutput(async () => WebhooksGet.run(['--id', 'wh-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌──────────────┬────────────────────────────────────────────────────────────────────────┐
        │   Webhook    │                                                                        │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ ID           │ wh-1                                                                   │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Label        │ My webhook                                                             │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Schema       │ {"type":"object"}                                                      │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Security     │ HMAC (header: X-Amplience-Signature, algorithm: SHA256, encoding: HEX) │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ URL          │ https://hooks.example.com/wh-1                                         │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Hub          │ hub-123                                                                │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Organization │ org-1                                                                  │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Created      │ 2024-01-01T00:00:00Z                                                   │
        ├──────────────┼────────────────────────────────────────────────────────────────────────┤
        │ Updated      │ 2024-01-02T00:00:00Z                                                   │
        └──────────────┴────────────────────────────────────────────────────────────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'wh-1'})
  })

  it('errors when no webhook matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockWebhook(null)

    const {error} = await captureOutput(async () => WebhooksGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No webhook found with id "missing"')
  })

  it('returns the webhook in the export shape, with a secret placeholder', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockWebhook(rawWebhook)

    const {result} = await captureOutput<ExportedWebhookListener>(async () =>
      WebhooksGet.run(['--id', 'wh-1', '--json']),
    )

    expect(result?.id).to.equal('wh-1')
    expect(result?.label).to.equal('My webhook')
    expect(result?.security).to.deep.equal({
      algorithm: 'SHA256',
      digestPrefix: null,
      encoding: 'HEX',
      header: 'X-Amplience-Signature',
      secret: '{{WORKFORCE_CLI:WEBHOOKS:My webhook:SECRET}}',
      type: 'hmac',
    })
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockWebhook(rawWebhook)
    inputMock.mockResolvedValueOnce('wh-1')

    await captureOutput(async () => WebhooksGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Webhook ID'})
  })
})
