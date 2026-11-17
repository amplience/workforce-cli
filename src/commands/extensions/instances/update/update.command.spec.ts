import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {confirm, input} from '../../../../lib/prompts.js'
import {fetchExtensionInstance} from '../get/get.service.js'
import ExtensionsInstancesUpdate from './update.command.js'

vi.mock('../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../get/get.service.js')>()),
  fetchExtensionInstance: vi.fn(async (_token: string, id: string) => ({cmsHub: {id: 'hub-123'}, id})),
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

vi.mock('../../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const sampleInstance: ExtensionInstance = {
  cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
  createdBy: {id: 'user-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Updated',
  env: {key: 'value'},
  extension: {cmsHub: {id: 'hub-123', userPermissions: ['READ']}, id: 'ext-1', label: 'My Extension'},
  extensionRelease: {envSchema: {}, id: 'rel-1', label: 'v1.0.0'},
  id: 'inst-1',
  label: 'Updated label',
  organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
  updatedDate: '2024-01-02T00:00:00Z',
}

function mockUpdatedInstance(instance: ExtensionInstance): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateExtensionInstance: instance,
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

describe('extensions instances update', () => {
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
    const {error} = await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates only the fields provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--label', 'New label']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({id: 'inst-1', label: 'New label'})
  })

  it('updates the env when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--env', JSON.stringify({updated: true})]),
    )

    expect(getVariables()).to.deep.equal({env: {updated: true}, id: 'inst-1'})
  })

  it('reads the env from a file path', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)
    // Treat the --env value as a path that resolves to a file on disk.
    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockImplementation(async (path) => {
      if (String(path).endsWith('credentials.json')) {
        return storedProfiles as string
      }

      return JSON.stringify({ENV_VAR: 'some-env-var'})
    })

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--env', './env.json']))

    expect(readFileMock).toHaveBeenCalledWith('./env.json', 'utf8')
    expect(getVariables()).to.deep.equal({env: {ENV_VAR: 'some-env-var'}, id: 'inst-1'})
  })

  it('updates the extension release when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--extension-release-id', 'rel-2']),
    )

    expect(getVariables()).to.deep.equal({extensionReleaseId: 'rel-2', id: 'inst-1'})
  })

  it('updates from an instance file in the get/export shape', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const contents = JSON.stringify({
      description: 'From file',
      env: {key: 'value'},
      extension: {id: 'ext-1'},
      extensionRelease: {id: 'rel-2'},
      id: 'inst-1',
      label: 'From file label',
    })
    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--file', contents]))

    expect(getVariables()).to.deep.equal({
      description: 'From file',
      env: {key: 'value'},
      extensionReleaseId: 'rel-2',
      id: 'inst-1',
      label: 'From file label',
    })
  })

  it('errors when --env is not valid JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--env', '{not json']),
    )

    expect(error?.message).to.contain('The --env value is not valid JSON')
  })

  it('prompts for the text fields when only the id is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('Prompted description')

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1']))

    expect(inputMock).toHaveBeenCalledTimes(2)
    expect(getVariables()).to.deep.equal({description: 'Prompted description', id: 'inst-1', label: 'Prompted label'})
  })

  it('leaves a field unchanged when its prompt is left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('') // description left blank

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1']))

    expect(getVariables()).to.deep.equal({id: 'inst-1', label: 'Prompted label'})
  })

  it('errors when the interactive prompts are all left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    inputMock.mockResolvedValue('')

    const {error} = await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1']))

    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('errors when only the id is provided in non-interactive mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const {error} = await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--no-input']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('updates from a file passed as raw contents', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const contents = JSON.stringify({id: 'inst-1', label: 'File label'})

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--file', contents]))

    expect(getVariables()).to.deep.equal({id: 'inst-1', label: 'File label'})
  })

  it('errors when the file is missing the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--file', JSON.stringify({label: 'No id'})]),
    )

    expect(error?.message).to.contain('must contain an "id" string property')
  })

  it('aborts without updating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--label', 'New']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    await captureOutput(async () => ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--label', 'New', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('returns the updated instance as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedInstance(sampleInstance)

    const {result} = await captureOutput<ExtensionInstance>(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'inst-1', '--label', 'New', '--json']),
    )

    expect(result?.id).to.equal('inst-1')
    expect(result?.label).to.equal('Updated label')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchExtensionInstance).mockResolvedValueOnce({cmsHub: {id: 'hub-other'}, id: 'id-1'} as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesUpdate.run(['--id', 'id-1', '--label', 'New label', '--force']),
    )

    expect(error?.message).to.contain('Extension instance "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
