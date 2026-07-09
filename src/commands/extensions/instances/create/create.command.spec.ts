import {confirm, input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import ExtensionsInstancesCreate from './create.command.js'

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

vi.mock('@inquirer/prompts', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const sampleInstance: ExtensionInstance = {
  cmsHub: {id: 'hub-123'},
  createdBy: {id: 'user-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: null,
  env: {key: 'value'},
  extension: {id: 'ext-1'},
  extensionRelease: {id: 'rel-1'},
  id: 'inst-1',
  label: 'My instance',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
}

const envJson = JSON.stringify({key: 'value'})

function mockCreatedInstance(instance: ExtensionInstance): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        createExtensionInstance: instance,
      },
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

describe('extensions instances create', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a
    // file.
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
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', envJson]),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates an instance with the required flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    await captureOutput(async () =>
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', envJson]),
    )

    expect(inputMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      env: {key: 'value'},
      extensionId: 'ext-1',
      label: 'My instance',
    })
  })

  it('sends description and extensionReleaseId when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    await captureOutput(async () =>
      ExtensionsInstancesCreate.run([
        '--extension-id',
        'ext-1',
        '--label',
        'My instance',
        '--env',
        envJson,
        '--description',
        'A description',
        '--extension-release-id',
        'rel-1',
      ]),
    )

    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'A description',
      env: {key: 'value'},
      extensionId: 'ext-1',
      extensionReleaseId: 'rel-1',
      label: 'My instance',
    })
  })

  it('creates an instance from a file passed as raw contents', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    const contents = JSON.stringify({
      description: 'From file',
      env: {key: 'value'},
      extensionId: 'ext-1',
      label: 'My instance',
    })

    await captureOutput(async () => ExtensionsInstancesCreate.run(['--file', contents]))

    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'From file',
      env: {key: 'value'},
      extensionId: 'ext-1',
      label: 'My instance',
    })
  })

  it('errors when --env is not valid JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', '{not json']),
    )

    expect(error?.message).to.contain('The --env value is not valid JSON')
  })

  it('prompts interactively for fields not provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    inputMock.mockResolvedValueOnce('ext-1').mockResolvedValueOnce('My instance').mockResolvedValueOnce(envJson)

    await captureOutput(async () => ExtensionsInstancesCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(3)
    expect(getVariables()).to.deep.equal({
      cmsHubId: 'hub-123',
      env: {key: 'value'},
      extensionId: 'ext-1',
      label: 'My instance',
    })
  })

  it('returns the created instance as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    const {result} = await captureOutput<ExtensionInstance>(async () =>
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', envJson, '--json']),
    )

    expect(result?.id).to.equal('inst-1')
    expect(result?.label).to.equal('My instance')
  })

  it('aborts without creating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', envJson]),
    )

    expect(error?.message).to.contain('Aborted')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedInstance(sampleInstance)

    await captureOutput(async () =>
      ExtensionsInstancesCreate.run(['--extension-id', 'ext-1', '--label', 'My instance', '--env', envJson, '--force']),
    )

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('errors instead of prompting for missing fields when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsInstancesCreate.run(['--force']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('The --extension-id flag is required when using --force')
  })
})
