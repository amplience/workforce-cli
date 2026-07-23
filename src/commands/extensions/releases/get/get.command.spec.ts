import {input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import ExtensionsReleasesGet from './get.command.js'

vi.mock('@inquirer/prompts', () => ({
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

function mockRelease(release: ExtensionRelease | null): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: release,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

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
  releaseNotes: 'Initial release',
  sourceFiles: [{content: 'export default {}', path: 'index.js'}],
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('extensions releases get', () => {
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
    const {error} = await captureOutput(async () => ExtensionsReleasesGet.run(['--id', 'rel-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets a release and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockRelease(sampleRelease)

    const {stdout} = await captureOutput(async () => ExtensionsReleasesGet.run(['--id', 'rel-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────────────────┬──────────────────────┐
        │ Extension Release │                      │
        ├───────────────────┼──────────────────────┤
        │ ID                │ rel-1                │
        ├───────────────────┼──────────────────────┤
        │ Extension         │ ext-1                │
        ├───────────────────┼──────────────────────┤
        │ Label             │ 1.0.0                │
        ├───────────────────┼──────────────────────┤
        │ Release Notes     │ Initial release      │
        ├───────────────────┼──────────────────────┤
        │ Draft             │ true                 │
        ├───────────────────┼──────────────────────┤
        │ Deprecated        │ false                │
        ├───────────────────┼──────────────────────┤
        │ Latest            │ false                │
        ├───────────────────┼──────────────────────┤
        │ Created           │ 2024-01-01T00:00:00Z │
        ├───────────────────┼──────────────────────┤
        │ Updated           │ 2024-01-02T00:00:00Z │
        └───────────────────┴──────────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'rel-1'})
  })

  it('errors when no release matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockRelease(null)

    const {error} = await captureOutput(async () => ExtensionsReleasesGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No extension release found with id "missing"')
    expect(error?.message).to.contain('Run "workforce extensions list"')
  })

  it('returns the release as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockRelease(sampleRelease)

    const {result} = await captureOutput<ExtensionRelease>(async () =>
      ExtensionsReleasesGet.run(['--id', 'rel-1', '--json']),
    )

    expect(result?.id).to.equal('rel-1')
    expect(result?.label).to.equal('1.0.0')
    expect(result?.extension.id).to.equal('ext-1')
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockRelease(sampleRelease)
    inputMock.mockResolvedValueOnce('rel-1')

    await captureOutput(async () => ExtensionsReleasesGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Id'})
  })
})
