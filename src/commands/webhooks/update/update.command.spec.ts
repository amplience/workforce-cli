import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {WebhookListener} from '../../../types/webhooks.js'

import {confirm, input, password, select} from '../../../lib/prompts.js'
import {fetchWebhookListener} from '../get/get.service.js'
import WebhooksUpdate from './update.command.js'

vi.mock('../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../get/get.service.js')>()),
  fetchWebhookListener: vi.fn(async (_token: string, id: string) => ({cmsHub: {id: 'hub-123'}, id})),
}))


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
const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)

const rawWebhook = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'wh-1',
  label: 'Updated label',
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
  label: 'Updated label',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {type: 'none'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://hooks.example.com/wh-1',
}

function mockUpdatedWebhook(webhook: Record<string, unknown>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {updateWebhookListener: webhook},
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

describe('webhooks update', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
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
    const {error} = await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates only the fields provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--label', 'Updated label']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({id: 'wh-1', label: 'Updated label'})
  })

  it('updates the schema when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--schema', '{"type":"object","new":true}']))

    expect(getVariables()).to.deep.equal({id: 'wh-1', schema: '{"type":"object","new":true}'})
  })

  it('switches security to none', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--security-type', 'none']))

    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {none: {dangerouslyAllowUnauthenticated: true}},
    })
  })

  it('updates only the provided HMAC fields, prompting for an optional new secret', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('new-secret')

    await captureOutput(async () =>
      WebhooksUpdate.run(['--id', 'wh-1', '--security-type', 'hmac', '--hmac-header', 'X-New-Header']),
    )

    expect(passwordMock).toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header', secret: 'new-secret'}},
    })
  })

  it('leaves the secret unchanged when the prompt is left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('')

    await captureOutput(async () =>
      WebhooksUpdate.run(['--id', 'wh-1', '--security-type', 'hmac', '--hmac-header', 'X-New-Header']),
    )

    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header'}},
    })
  })

  it('skips the secret prompt under --no-input', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    await captureOutput(async () =>
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
        '--force',
        '--no-input',
      ]),
    )

    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header'}},
    })
  })

  it('reads the new HMAC secret from --secret-file without prompting', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    mockSecretFile('./secret.txt', 'file-secret\n')

    await captureOutput(async () =>
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
        '--secret-file',
        './secret.txt',
      ]),
    )

    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header', secret: 'file-secret'}},
    })
  })

  it('reads the new HMAC secret from stdin via --secret-file -', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    setStdin(fakeStdin('stdin-secret\n'))

    await captureOutput(async () =>
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
        '--secret-file',
        '-',
      ]),
    )

    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header', secret: 'stdin-secret'}},
    })
  })

  it('errors when the --secret-file path does not exist', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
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
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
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
      WebhooksUpdate.run([
        '--id',
        'wh-1',
        '--security-type',
        'hmac',
        '--hmac-header',
        'X-New-Header',
        '--secret',
        'abc',
      ]),
    )

    expect(error?.message).to.contain('Nonexistent flag: --secret')
    expect(passwordMock).not.toHaveBeenCalled()
  })

  it('errors when --secret-file is used without --security-type hmac', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      WebhooksUpdate.run(['--id', 'wh-1', '--label', 'New', '--secret-file', './secret.txt']),
    )

    expect(error?.message).to.contain('can only be set with --security-type hmac')
  })

  it('treats a prompted secret as literal text, never a file path', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    passwordMock.mockResolvedValue('./not/a/file.txt')
    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--security-type', 'hmac']))

    expect(getVariables()).to.deep.equal({id: 'wh-1', security: {hmac: {secret: './not/a/file.txt'}}})
  })

  it('updates from --file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    const fileContents = JSON.stringify({id: 'wh-1', label: 'Updated label', security: {header: 'X-New', type: 'hmac'}})

    await captureOutput(async () => WebhooksUpdate.run(['--file', fileContents]))

    expect(passwordMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      label: 'Updated label',
      security: {hmac: {header: 'X-New'}},
    })
  })

  it('errors when the file has no id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      WebhooksUpdate.run(['--file', JSON.stringify({label: 'Updated label'})]),
    )

    expect(error?.message).to.contain('"id"')
  })

  it('errors when the file has no updatable field', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => WebhooksUpdate.run(['--file', JSON.stringify({id: 'wh-1'})]))

    expect(error?.message).to.contain('at least one of')
  })

  it('errors when no update flags are provided and --no-input is set', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1', '--no-input']))

    expect(error?.message).to.contain('Provide at least one field to update')
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      WebhooksUpdate.run(['--id', 'wh-1', '--label', 'Updated label']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
  })

  it('returns the updated webhook as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    const {result} = await captureOutput<WebhookListener>(async () =>
      WebhooksUpdate.run(['--id', 'wh-1', '--label', 'Updated label', '--json']),
    )

    expect(result).to.deep.equal(sampleWebhook)
  })

  it('prompts for the label and schema when no update flags are provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    inputMock.mockResolvedValueOnce('wh-1').mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('')
    confirmMock.mockResolvedValueOnce(false)

    await captureOutput(async () => WebhooksUpdate.run([]))

    expect(getVariables()).to.deep.equal({id: 'wh-1', label: 'Prompted label'})
  })

  it('prompts for the security configuration and switches to none interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    inputMock.mockResolvedValueOnce('').mockResolvedValueOnce('')
    confirmMock.mockResolvedValueOnce(true)
    selectMock.mockResolvedValueOnce('none')

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1']))

    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {none: {dangerouslyAllowUnauthenticated: true}},
    })
  })

  it('prompts for the HMAC security fields interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    inputMock
      .mockResolvedValueOnce('') // label
      .mockResolvedValueOnce('') // schema
      .mockResolvedValueOnce('X-New-Header') // hmac header
    confirmMock.mockResolvedValueOnce(true)
    selectMock.mockResolvedValueOnce('hmac').mockResolvedValueOnce('SHA256').mockResolvedValueOnce('HEX')
    passwordMock.mockResolvedValueOnce('new-secret')

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1']))

    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-New-Header', secret: 'new-secret'}},
    })
  })

  it('leaves unentered HMAC sub-fields unchanged when prompted interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)
    inputMock
      .mockResolvedValueOnce('') // label
      .mockResolvedValueOnce('') // schema
      .mockResolvedValueOnce('X-New-Header') // hmac header
    confirmMock.mockResolvedValueOnce(true)
    selectMock.mockResolvedValueOnce('hmac').mockResolvedValueOnce('').mockResolvedValueOnce('')
    passwordMock.mockResolvedValueOnce('')

    await captureOutput(async () => WebhooksUpdate.run(['--id', 'wh-1']))

    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {header: 'X-New-Header'}},
    })
  })

  it('leaves the secret unchanged when the file holds an export placeholder', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedWebhook(rawWebhook)

    const fileContents = JSON.stringify({
      id: 'wh-1',
      security: {
        algorithm: 'SHA256',
        encoding: 'HEX',
        header: 'X-New-Header',
        secret: '{{WORKFORCE_CLI:WEBHOOKS:Order created:SECRET}}',
        type: 'hmac',
      },
    })
    await captureOutput(async () => WebhooksUpdate.run(['--file', fileContents]))

    expect(getVariables()).to.deep.equal({
      id: 'wh-1',
      security: {hmac: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-New-Header'}},
    })
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchWebhookListener).mockResolvedValueOnce(({cmsHub: {id: 'hub-other'}, id: 'id-1'}) as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => WebhooksUpdate.run(['--id', 'id-1', '--label', 'New label', '--force']))

    expect(error?.message).to.contain('Webhook "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
