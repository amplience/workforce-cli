import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {confirm, input} from '../../../lib/prompts.js'
import {fetchExtension} from '../get/get.service.js'
import ExtensionsUpdate from './update.command.js'

vi.mock('../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../get/get.service.js')>()),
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

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const sampleExtension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Updated description',
  icon: 'https://example.com/icon.png',
  id: 'ext-1',
  label: 'Updated label',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com',
  visibility: 'PUBLIC',
}

function mockUpdatedExtension(extension: Extension): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateExtension: extension,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('extensions update', () => {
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
    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates only the fields provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New label']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'ext-1', label: 'New label'})
  })

  it('updates the visibility when provided as a flag', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--visibility', 'PUBLIC']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'ext-1', visibility: 'PUBLIC'})
  })

  it('errors when only the id is provided and no update fields (non-interactive)', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--force']))

    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('prompts for the update fields interactively when none are provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    inputMock
      .mockResolvedValueOnce('ext-1') // Id
      .mockResolvedValueOnce('New label') // Label
      .mockResolvedValueOnce('') // Description (left blank)
      .mockResolvedValueOnce('') // URL (left blank)
      .mockResolvedValueOnce('') // Icon (left blank)

    await captureOutput(async () => ExtensionsUpdate.run([]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'ext-1', label: 'New label'})
  })

  it('errors when the interactive prompts are all left blank', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    inputMock.mockResolvedValue('')

    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1']))

    expect(error?.message).to.contain('Provide at least one field to update')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('updates a single field from a file without requiring the others', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    await captureOutput(async () =>
      ExtensionsUpdate.run(['--file', JSON.stringify({id: 'ext-1', label: 'Only a label'})]),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'ext-1', label: 'Only a label'})
  })

  it('updates from a file passed as raw contents', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    const contents = JSON.stringify({
      description: 'File description',
      icon: 'https://example.com/file-icon.png',
      id: 'ext-1',
      label: 'File label',
      url: 'https://file.example.com',
    })

    await captureOutput(async () => ExtensionsUpdate.run(['--file', contents]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      description: 'File description',
      icon: 'https://example.com/file-icon.png',
      id: 'ext-1',
      label: 'File label',
      url: 'https://file.example.com',
    })
  })

  it('errors when the file has no updatable fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--file', JSON.stringify({id: 'ext-1'})]))

    expect(error?.message).to.contain(
      'must contain "id" and at least one of "label", "description", "url", "icon" or "visibility"',
    )
  })

  it('aborts without updating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New label']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New label', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('returns the updated extension as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    const {result} = await captureOutput<Extension>(async () =>
      ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New label', '--json']),
    )

    expect(result?.id).to.equal('ext-1')
    expect(result?.label).to.equal('Updated label')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchExtension).mockResolvedValueOnce(({cmsHub: {id: 'hub-other'}, id: 'id-1', visibility: 'PRIVATE'}) as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--id', 'id-1', '--label', 'New label', '--force']))

    expect(error?.message).to.contain('Extension "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
