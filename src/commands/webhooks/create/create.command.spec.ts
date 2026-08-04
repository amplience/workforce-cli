import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {WebhookListener} from '../../../types/webhooks.js'

import {confirm, input, password, select} from '../../../lib/prompts.js'
import WebhooksCreate from './create.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
  password: vi.fn(),
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const passwordMock = vi.mocked(password)
const selectMock = vi.mocked(select)
const confirmMock = vi.mocked(confirm)

const rawWebhook = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'wh-1',
  label: 'Order created',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {__typename: 'WebhookListenerSecurityNone'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://hooks.example.com/wh-1',
}

const sampleWebhook: WebhookListener = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'wh-1',
  label: 'Order created',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {type: 'none'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://hooks.example.com/wh-1',
}

function mockCreatedWebhook(webhook: Record<string, unknown>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {createWebhookListener: webhook},
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

function getVariables(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  return (JSON.parse(init.body) as {variables: Record<string, unknown>}).variables
}

describe('webhooks create', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a file.
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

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
    process.env.COLUMNS = originalColumns
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      WebhooksCreate.run(['--label', 'Order created', '--schema', '{}', '--security-type', 'none']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a webhook with no security', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)

    await captureOutput(async () =>
      WebhooksCreate.run(['--label', 'Order created', '--schema', '{"type":"object"}', '--security-type', 'none']),
    )

    expect(inputMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {none: {dangerouslyAllowUnauthenticated: true}},
    })
  })

  it('creates a webhook with HMAC security, prompting for the secret', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('shh-secret')

    await captureOutput(async () =>
      WebhooksCreate.run([
        '--label',
        'Order created',
        '--schema',
        '{"type":"object"}',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-Amplience-Signature',
        '--hmac-algorithm',
        'SHA256',
        '--hmac-encoding',
        'HEX',
      ]),
    )

    expect(passwordMock).toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {
        hmac: {
          algorithm: 'SHA256',
          encoding: 'HEX',
          header: 'X-Amplience-Signature',
          secret: 'shh-secret',
        },
      },
    })
  })

  it('errors when --force is used without a secret for HMAC security', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      WebhooksCreate.run([
        '--label',
        'Order created',
        '--schema',
        '{"type":"object"}',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-Amplience-Signature',
        '--hmac-algorithm',
        'SHA256',
        '--hmac-encoding',
        'HEX',
        '--force',
      ]),
    )

    expect(error?.message).to.contain('--file')
    expect(passwordMock).not.toHaveBeenCalled()
  })

  it('creates a webhook from --file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)

    const fileContents = JSON.stringify({
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {
        algorithm: 'SHA256',
        encoding: 'HEX',
        header: 'X-Amplience-Signature',
        secret: 'file-secret',
        type: 'hmac',
      },
    })

    await captureOutput(async () => WebhooksCreate.run(['--file', fileContents]))

    expect(inputMock).not.toHaveBeenCalled()
    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {
        hmac: {
          algorithm: 'SHA256',
          encoding: 'HEX',
          header: 'X-Amplience-Signature',
          secret: 'file-secret',
        },
      },
    })
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      WebhooksCreate.run(['--label', 'Order created', '--schema', '{"type":"object"}', '--security-type', 'none']),
    )

    expect(error?.message).to.contain('Aborted')
  })

  it('returns the created webhook as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)

    const {result} = await captureOutput<WebhookListener>(async () =>
      WebhooksCreate.run([
        '--label',
        'Order created',
        '--schema',
        '{"type":"object"}',
        '--security-type',
        'none',
        '--json',
      ]),
    )

    expect(result).to.deep.equal(sampleWebhook)
  })

  it('prompts for missing fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    inputMock.mockResolvedValueOnce('Order created').mockResolvedValueOnce('{"type":"object"}')
    selectMock.mockResolvedValueOnce('none')

    await captureOutput(async () => WebhooksCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(2)
    expect(selectMock).toHaveBeenCalledTimes(1)
  })
})
