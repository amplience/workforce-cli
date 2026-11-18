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

function fakeStdin(data: string): NodeJS.ReadStream {
  return {
    isTTY: false,
    setEncoding: vi.fn(),
    async *[Symbol.asyncIterator]() {
      yield data
    },
  } as unknown as NodeJS.ReadStream
}

function setStdin(stream: NodeJS.ReadStream): void {
  Object.defineProperty(process, 'stdin', {configurable: true, get: () => stream})
}

function mockSecretFile(path: string, contents: string): void {
  statMock.mockImplementation(async (filePath) => {
    if (filePath === path) {
      return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
    }

    throw new Error('ENOENT')
  })
  const credentialsRead = readFileMock.getMockImplementation()!
  readFileMock.mockImplementation(async (filePath, ...rest) =>
    filePath === path ? contents : (credentialsRead as (...args: unknown[]) => Promise<string>)(filePath, ...rest),
  )
}

describe('webhooks create', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a file.
    statMock.mockRejectedValue(new Error('ENOENT'))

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

  it('errors when --no-input is used without a --secret-file for HMAC security', async () => {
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
        '--no-input',
      ]),
    )

    expect(error?.message).to.contain('The --secret-file flag is required')
    expect(passwordMock).not.toHaveBeenCalled()
  })

  it('reads the HMAC secret from --secret-file without prompting', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    mockSecretFile('./secret.txt', 'file-secret\n')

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
        '--secret-file',
        './secret.txt',
      ]),
    )

    expect(passwordMock).not.toHaveBeenCalled()
    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('file-secret')
  })

  it('reads the HMAC secret from stdin via --secret-file -', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    setStdin(fakeStdin('stdin-secret\n'))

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
        '--secret-file',
        '-',
      ]),
    )

    expect(passwordMock).not.toHaveBeenCalled()
    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('stdin-secret')
  })

  it('errors when the --secret-file path does not exist', async () => {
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
        '--secret-file',
        './missing.txt',
      ]),
    )

    expect(error?.message).to.contain('must be the path to an existing file, or "-" to read from stdin')
    expect(error?.message).not.to.contain('missing.txt')
  })

  it('errors when the --secret-file value is inline text, not a file', async () => {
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
        '--secret-file',
        'hunter2',
      ]),
    )

    expect(error?.message).to.contain('must be the path to an existing file, or "-" to read from stdin')
    expect(error?.message).not.to.contain('hunter2')
  })

  it('rejects the removed --secret flag', async () => {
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
        '--secret',
        'abc',
      ]),
    )

    expect(error?.message).to.contain('Nonexistent flag: --secret')
    expect(passwordMock).not.toHaveBeenCalled()
  })

  it('errors when --secret-file is used without HMAC security', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      WebhooksCreate.run([
        '--label',
        'Order created',
        '--schema',
        '{"type":"object"}',
        '--security-type',
        'none',
        '--secret-file',
        './secret.txt',
      ]),
    )

    expect(error?.message).to.contain('can only be set with --security-type hmac')
  })

  it('treats a prompted HMAC secret as literal text, never a file path', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('./not/a/file.txt')
    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)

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

    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('./not/a/file.txt')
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

  it('uses --secret-file for an HMAC webhook file without a secret (get shape)', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    mockSecretFile('./secret.txt', 'file-secret\n')

    const fileContents = JSON.stringify({
      cmsHub: {id: 'hub-123'},
      id: 'wh-1',
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'HEX', header: 'X-Sig', type: 'hmac'},
    })

    await captureOutput(async () => WebhooksCreate.run(['--file', fileContents, '--secret-file', './secret.txt']))

    expect(passwordMock).not.toHaveBeenCalled()
    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('file-secret')
  })

  it('replaces an export placeholder secret with the --secret-file value', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    mockSecretFile('./secret.txt', 'real-secret')

    const fileContents = JSON.stringify({
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {
        algorithm: 'SHA256',
        encoding: 'HEX',
        header: 'X-Sig',
        secret: '{{WORKFORCE_CLI:WEBHOOKS:Order created:SECRET}}',
        type: 'hmac',
      },
    })

    await captureOutput(async () => WebhooksCreate.run(['--file', fileContents, '--secret-file', './secret.txt']))

    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('real-secret')
  })

  it('prompts for the secret when the file has none', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('prompted-secret')

    const fileContents = JSON.stringify({
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Sig', type: 'hmac'},
    })

    await captureOutput(async () => WebhooksCreate.run(['--file', fileContents]))

    expect(passwordMock).toHaveBeenCalledTimes(1)
    expect((getVariables().security as {hmac: {secret: string}}).hmac.secret).toBe('prompted-secret')
  })

  it('errors with --no-input when the file has no real secret and no --secret-file is given', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedWebhook(rawWebhook)

    const fileContents = JSON.stringify({
      label: 'Order created',
      schema: '{"type":"object"}',
      security: {
        algorithm: 'SHA256',
        encoding: 'HEX',
        header: 'X-Sig',
        secret: '{{WORKFORCE_CLI:WEBHOOKS:Order created:SECRET}}',
        type: 'hmac',
      },
    })

    const {error} = await captureOutput(async () => WebhooksCreate.run(['--file', fileContents, '--no-input']))

    expect(error?.message).to.contain('The --secret-file flag is required')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      WebhooksCreate.run(['--label', 'Order created', '--schema', '{"type":"object"}', '--security-type', 'none']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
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
