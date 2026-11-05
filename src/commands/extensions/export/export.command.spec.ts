import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import ExtensionsExport from './export.command.js'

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

function mockExtensionsPages(
  pages: Array<{extensions: Extension[]; pageInfo: {endCursor: null | string; hasNextPage: boolean}}>,
): void {
  let call = 0
  const fetchMock = vi.fn(async () => {
    const page = pages[Math.min(call, pages.length - 1)]
    call += 1
    return {
      json: async () => ({
        data: {
          node: {
            extensions: {
              edges: page.extensions.map((extension) => ({node: extension})),
              pageInfo: {
                endCursor: page.pageInfo.endCursor,
                hasNextPage: page.pageInfo.hasNextPage,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

function extension(overrides: Partial<Extension> & {id: string}): Extension {
  return {
    cmsHub: {id: 'hub-123'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: 'An example extension',
    icon: 'https://example.com/icon.png',
    label: overrides.id,
    organization: {id: 'org-1'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    url: 'https://example.com',
    visibility: 'PRIVATE',
    ...overrides,
  }
}

describe('extensions export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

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
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => ExtensionsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports all extensions as newline-delimited JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = extension({id: 'first'})
    const second = extension({id: 'second'})
    mockExtensionsPages([{extensions: [first, second], pageInfo: {endCursor: null, hasNextPage: false}}])

    const {stdout} = await captureOutput(async () => ExtensionsExport.run([]))
    expect(stdout).toEqual(`${JSON.stringify(first)}\n${JSON.stringify(second)}\n`)
  })

  it('exports all extensions as a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = extension({id: 'first'})
    mockExtensionsPages([{extensions: [first], pageInfo: {endCursor: null, hasNextPage: false}}])

    const {stdout} = await captureOutput(async () => ExtensionsExport.run(['--format', 'json']))
    expect(stdout).toEqual(`${JSON.stringify([first], null, 2)}\n`)
  })

  it('paginates through every page', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = extension({id: 'first'})
    const second = extension({id: 'second'})
    mockExtensionsPages([
      {extensions: [first], pageInfo: {endCursor: 'cursor-1', hasNextPage: true}},
      {extensions: [second], pageInfo: {endCursor: null, hasNextPage: false}},
    ])

    const {stdout} = await captureOutput(async () => ExtensionsExport.run([]))
    expect(stdout).toEqual(`${JSON.stringify(first)}\n${JSON.stringify(second)}\n`)
  })
})
