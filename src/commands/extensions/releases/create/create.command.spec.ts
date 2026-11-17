import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {confirm, input} from '../../../../lib/prompts.js'
import {fetchExtension} from '../../get/get.service.js'
import ExtensionsReleasesCreate from './create.command.js'

vi.mock('../../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../get/get.service.js')>()),
  fetchExtension: vi.fn(async (_token: string, id: string) => ({cmsHub: {id: 'hub-123'}, id, visibility: 'PRIVATE'})),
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

const sampleRelease: ExtensionRelease = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: '1.0.0',
  latest: false,
  releaseNotes: null,
  sourceFiles: [{content: 'export default {}', path: 'index.js'}],
  updatedDate: '2024-01-02T00:00:00Z',
}

const sourceFilesJson = JSON.stringify([{content: 'export default {}', path: 'index.js'}])

function mockCreatedRelease(release: ExtensionRelease): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        createExtensionRelease: release,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('extensions releases create', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a
    // file.
    statMock.mockRejectedValue(new Error('ENOENT'))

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
    const {error} = await captureOutput(async () =>
      ExtensionsReleasesCreate.run(['--extension-id', 'ext-1', '--label', '1.0.0', '--source-files', sourceFilesJson]),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a release with the required flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    await captureOutput(async () =>
      ExtensionsReleasesCreate.run(['--extension-id', 'ext-1', '--label', '1.0.0', '--source-files', sourceFilesJson]),
    )

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      extensionId: 'ext-1',
      label: '1.0.0',
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    })
  })

  it('sends draft and latest when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    await captureOutput(async () =>
      ExtensionsReleasesCreate.run([
        '--extension-id',
        'ext-1',
        '--label',
        '1.0.0',
        '--source-files',
        sourceFilesJson,
        '--no-draft',
        '--latest',
      ]),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      draft: false,
      extensionId: 'ext-1',
      label: '1.0.0',
      latest: true,
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    })
  })

  it('creates a release from a file passed as raw contents', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    const contents = JSON.stringify({
      extension: {id: 'ext-1'},
      label: '1.0.0',
      releaseNotes: 'From file',
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    })

    await captureOutput(async () => ExtensionsReleasesCreate.run(['--file', contents]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      extensionId: 'ext-1',
      label: '1.0.0',
      releaseNotes: 'From file',
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    })
  })

  it('errors when the file uses a flat extensionId instead of the exported extension object', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    const contents = JSON.stringify({extensionId: 'ext-1', label: '1.0.0', sourceFiles: []})
    const {error} = await captureOutput(async () => ExtensionsReleasesCreate.run(['--file', contents]))

    expect(error?.message).to.contain('must contain an "extension" object with an "id" string')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('errors when --source-files is not a valid source files array', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesCreate.run(['--extension-id', 'ext-1', '--label', '1.0.0', '--source-files', '[{"path":"x"}]']),
    )

    expect(error?.message).to.contain('must be a JSON array of {path, content} objects')
  })

  it('prompts interactively for fields not provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    inputMock.mockResolvedValueOnce(sourceFilesJson).mockResolvedValueOnce('ext-1').mockResolvedValueOnce('1.0.0')

    await captureOutput(async () => ExtensionsReleasesCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(3)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      extensionId: 'ext-1',
      label: '1.0.0',
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    })
  })

  it('returns the created release as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    const {result} = await captureOutput<ExtensionRelease>(async () =>
      ExtensionsReleasesCreate.run([
        '--extension-id',
        'ext-1',
        '--label',
        '1.0.0',
        '--source-files',
        sourceFilesJson,
        '--json',
      ]),
    )

    expect(result?.id).to.equal('rel-1')
    expect(result?.label).to.equal('1.0.0')
  })

  it('aborts without creating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      ExtensionsReleasesCreate.run(['--extension-id', 'ext-1', '--label', '1.0.0', '--source-files', sourceFilesJson]),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedRelease(sampleRelease)

    await captureOutput(async () =>
      ExtensionsReleasesCreate.run([
        '--extension-id',
        'ext-1',
        '--label',
        '1.0.0',
        '--source-files',
        sourceFilesJson,
        '--force',
      ]),
    )

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('errors instead of prompting for missing fields when --no-input is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsReleasesCreate.run(['--no-input']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('The --source-files flag is required')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchExtension).mockResolvedValueOnce({
      cmsHub: {id: 'hub-other'},
      id: 'id-1',
      visibility: 'PRIVATE',
    } as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesCreate.run(['--extension-id', 'id-1', '--label', '1.0.0', '--source-files', '[]', '--force']),
    )

    expect(error?.message).to.contain('Extension "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
