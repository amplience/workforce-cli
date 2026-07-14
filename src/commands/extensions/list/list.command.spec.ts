import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Extension, PageInfo} from '../../../types/extensions.js'

import ExtensionsList from './list.command.js'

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

function mockExtensions(extensions: Extension[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          extensions: {
            edges: extensions.map((extension) => ({node: extension})),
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

const sampleExtension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'An example extension',
  icon: 'https://example.com/icon.png',
  id: 'ext-1',
  label: 'My Extension',
  organization: {id: 'org-1'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://example.com',
  visibility: 'PRIVATE',
}

describe('extensions list', () => {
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
    const {error} = await captureOutput(async () => ExtensionsList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists extensions in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtensions([sampleExtension])

    const {stdout} = await captureOutput(async () => ExtensionsList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────┬──────────────────────────────┬──────────────────────────┬──────────────────────────┐
        │             ID             │         Label          │ Visibility │             URL              │         Created          │         Updated          │
        ├────────────────────────────┼────────────────────────┼────────────┼──────────────────────────────┼──────────────────────────┼──────────────────────────┤
        │ ext-1                      │ My Extension           │ PRIVATE    │ https://example.com          │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │
        └────────────────────────────┴────────────────────────┴────────────┴──────────────────────────────┴──────────────────────────┴──────────────────────────┘
      "
    `)
  })

  it('reports when there are no extensions', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtensions([])

    const {stdout} = await captureOutput(async () => ExtensionsList.run([]))
    expect(stdout).toEqual(`No extensions found.\n`)
  })

  it('passes pagination flags to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtensions([sampleExtension])

    await captureOutput(async () => ExtensionsList.run(['--first', '5', '--after', 'cursor-1']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', first: 5, hubId: 'hub-123'})
  })

  it('returns the page as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockExtensions([sampleExtension], {endCursor: 'cursor-2', hasNextPage: true})

    const {result} = await captureOutput<{extensions: Extension[]; pageInfo: PageInfo}>(async () =>
      ExtensionsList.run(['--json']),
    )

    expect(result?.extensions).to.deep.equal([sampleExtension])
    expect(result?.pageInfo.hasNextPage).to.equal(true)
    expect(result?.pageInfo.endCursor).to.equal('cursor-2')
  })
})
