import {confirm, input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import ExtensionsUpdate from './update.command.js'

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
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a
    // file.
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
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

  it('prompts for the fields when only the id is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    inputMock
      .mockResolvedValueOnce('Prompted label')
      .mockResolvedValueOnce('Prompted description')
      .mockResolvedValueOnce('https://prompted.example.com')
      .mockResolvedValueOnce('https://prompted.example.com/icon.png')

    await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1']))

    expect(inputMock).toHaveBeenCalledTimes(4)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      description: 'Prompted description',
      icon: 'https://prompted.example.com/icon.png',
      id: 'ext-1',
      label: 'Prompted label',
      url: 'https://prompted.example.com',
    })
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

  it('errors when the file is missing required properties', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)

    const {error} = await captureOutput(async () =>
      ExtensionsUpdate.run(['--file', JSON.stringify({id: 'ext-1', label: 'Only some fields'})]),
    )

    expect(error?.message).to.contain('must contain "id", "label", "description", "url" and "icon" string properties')
  })

  it('aborts without updating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedExtension(sampleExtension)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => ExtensionsUpdate.run(['--id', 'ext-1', '--label', 'New label']))

    expect(error?.message).to.contain('Aborted')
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
})
