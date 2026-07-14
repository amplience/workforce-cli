import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease, PageInfo} from '../../../../types/extensions.js'

import ExtensionsReleasesList from './list.command.js'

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

function mockReleases(releases: ExtensionRelease[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          releases: {
            edges: releases.map((release) => ({node: release})),
            pageInfo: {
              endCursor: null,
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: null,
              ...pageInfo,
            },
          },
        },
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
  createdDate: '2026-01-01T00:00:00.000Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: 'My Release',
  latest: false,
  releaseNotes: null,
  sourceFiles: [],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('extensions releases list', () => {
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
    const {error} = await captureOutput(async () => ExtensionsReleasesList.run(['--extension-id', 'ext-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsReleasesList.run(['--extension-id', 'ext-1']))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists extension releases in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockReleases([sampleRelease])

    const {stdout} = await captureOutput(async () => ExtensionsReleasesList.run(['--extension-id', 'ext-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────┬────────┬────────────┬────────┬──────────────────────────┬──────────────────────────┐
        │             ID             │       Label        │ Draft  │ Deprecated │ Latest │         Created          │         Updated          │
        ├────────────────────────────┼────────────────────┼────────┼────────────┼────────┼──────────────────────────┼──────────────────────────┤
        │ rel-1                      │ My Release         │ true   │ false      │ false  │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │
        └────────────────────────────┴────────────────────┴────────┴────────────┴────────┴──────────────────────────┴──────────────────────────┘
      "
    `)
  })

  it('reports when there are no releases', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockReleases([])

    const {stdout} = await captureOutput(async () => ExtensionsReleasesList.run(['--extension-id', 'ext-1']))
    expect(stdout).toEqual(`No extension releases found.\n`)
  })

  it('passes the extension id and pagination flags to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockReleases([sampleRelease])

    await captureOutput(async () =>
      ExtensionsReleasesList.run(['--extension-id', 'ext-1', '--first', '5', '--after', 'cursor-1']),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', extensionId: 'ext-1', first: 5})
  })

  it('returns the page as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockReleases([sampleRelease], {endCursor: 'cursor-2', hasNextPage: true})

    const {result} = await captureOutput<{pageInfo: PageInfo; releases: ExtensionRelease[]}>(async () =>
      ExtensionsReleasesList.run(['--extension-id', 'ext-1', '--json']),
    )

    expect(result?.releases).to.deep.equal([sampleRelease])
    expect(result?.pageInfo.hasNextPage).to.equal(true)
    expect(result?.pageInfo.endCursor).to.equal('cursor-2')
  })
})
