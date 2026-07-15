import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {input} from '../../../lib/prompts.js'
import ExtensionsGet from './get.command.js'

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

function mockExtension(extension: Extension | null): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: extension,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleExtension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'An example extension',
  icon: 'https://example.com/icon.png',
  id: 'ext-1',
  label: 'My Extension',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com',
  visibility: 'PRIVATE',
}

describe('extensions get', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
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
    const {error} = await captureOutput(async () => ExtensionsGet.run(['--id', 'ext-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets an extension and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtension(sampleExtension)

    const {stdout} = await captureOutput(async () => ExtensionsGet.run(['--id', 'ext-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌──────────────┬──────────────────────────────┐
        │  Extension   │                              │
        ├──────────────┼──────────────────────────────┤
        │ ID           │ ext-1                        │
        ├──────────────┼──────────────────────────────┤
        │ Label        │ My Extension                 │
        ├──────────────┼──────────────────────────────┤
        │ Description  │ An example extension         │
        ├──────────────┼──────────────────────────────┤
        │ URL          │ https://example.com          │
        ├──────────────┼──────────────────────────────┤
        │ Icon         │ https://example.com/icon.png │
        ├──────────────┼──────────────────────────────┤
        │ Visibility   │ PRIVATE                      │
        ├──────────────┼──────────────────────────────┤
        │ Hub          │ hub-123                      │
        ├──────────────┼──────────────────────────────┤
        │ Organization │ org-1                        │
        ├──────────────┼──────────────────────────────┤
        │ Created      │ 2024-01-01T00:00:00Z         │
        ├──────────────┼──────────────────────────────┤
        │ Updated      │ 2024-01-02T00:00:00Z         │
        └──────────────┴──────────────────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'ext-1'})
  })

  it('errors when no extension matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtension(null)

    const {error} = await captureOutput(async () => ExtensionsGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No extension found with id "missing"')
    expect(error?.message).to.contain('Run "workforce extensions list"')
  })

  it('returns the extension as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtension(sampleExtension)

    const {result} = await captureOutput<Extension>(async () => ExtensionsGet.run(['--id', 'ext-1', '--json']))

    expect(result?.id).to.equal('ext-1')
    expect(result?.label).to.equal('My Extension')
    expect(result?.visibility).to.equal('PRIVATE')
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtension(sampleExtension)
    inputMock.mockResolvedValueOnce('ext-1')

    await captureOutput(async () => ExtensionsGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Id'})
  })
})
