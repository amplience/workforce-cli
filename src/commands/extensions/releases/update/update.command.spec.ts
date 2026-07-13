import {confirm, input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import ExtensionsReleasesUpdate from './update.command.js'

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

const sampleRelease: ExtensionRelease = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: false,
  draft: false,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: '1.0.1',
  latest: true,
  releaseNotes: 'Updated',
  sourceFiles: [{content: 'export default {}', path: 'index.js'}],
  updatedDate: '2024-01-02T00:00:00Z',
}

function mockUpdatedRelease(release: ExtensionRelease): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateExtensionRelease: release,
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

describe('extensions releases update', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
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
    const {error} = await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates only the fields provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--label', '1.0.1']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(getVariables()).to.deep.equal({id: 'rel-1', label: '1.0.1'})
  })

  it('publishes a release with --no-draft', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--no-draft']))

    expect(getVariables()).to.deep.equal({draft: false, id: 'rel-1'})
  })

  it('marks a release as latest with --latest', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--latest']))

    expect(getVariables()).to.deep.equal({id: 'rel-1', latest: true})
  })

  it('archives a release with --deprecated', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--deprecated']))

    expect(getVariables()).to.deep.equal({deprecated: true, id: 'rel-1'})
  })

  it('updates the source files with --source-files', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () =>
      ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--source-files', JSON.stringify([{content: 'y', path: 'a.js'}])]),
    )

    expect(getVariables()).to.deep.equal({id: 'rel-1', sourceFiles: [{content: 'y', path: 'a.js'}]})
  })

  it('prompts for the text fields when only the id is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('Prompted notes')

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1']))

    expect(inputMock).toHaveBeenCalledTimes(2)
    expect(getVariables()).to.deep.equal({id: 'rel-1', label: 'Prompted label', releaseNotes: 'Prompted notes'})
  })

  it('leaves a field unchanged when its prompt is left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('') // release notes left blank

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1']))

    expect(getVariables()).to.deep.equal({id: 'rel-1', label: 'Prompted label'})
  })

  it('errors when the interactive prompts are all left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    inputMock.mockResolvedValue('')

    const {error} = await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1']))

    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('errors when only the id is provided in non-interactive mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    const {error} = await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--force']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('updates from a file passed as raw contents', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    const contents = JSON.stringify({deprecated: true, id: 'rel-1', label: '1.0.1'})

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--file', contents]))

    expect(getVariables()).to.deep.equal({deprecated: true, id: 'rel-1', label: '1.0.1'})
  })

  it('errors when the file is missing the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesUpdate.run(['--file', JSON.stringify({label: 'No id'})]),
    )

    expect(error?.message).to.contain('must contain an "id" string property')
  })

  it('aborts without updating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--latest']))

    expect(error?.message).to.contain('Aborted')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    await captureOutput(async () => ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--latest', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('returns the updated release as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedRelease(sampleRelease)

    const {result} = await captureOutput<ExtensionRelease>(async () =>
      ExtensionsReleasesUpdate.run(['--id', 'rel-1', '--latest', '--json']),
    )

    expect(result?.id).to.equal('rel-1')
    expect(result?.latest).to.equal(true)
  })
})
