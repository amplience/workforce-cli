import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import ExtensionsInstancesList from './list.command.js'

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

function mockInstances(instances: ExtensionInstance[]): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          extensionInstances: instances,
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleInstance: ExtensionInstance = {
  cmsHub: {id: 'hub-123'},
  createdBy: {id: 'user-1'},
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'An example instance',
  env: {},
  extension: {id: 'ext-1'},
  extensionRelease: {id: 'rel-1'},
  id: 'inst-1',
  label: 'My Instance',
  organization: {id: 'org-1'},
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('extensions instances list', () => {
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
    const {error} = await captureOutput(async () => ExtensionsInstancesList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsInstancesList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists extension instances in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([sampleInstance])

    const {stdout} = await captureOutput(async () => ExtensionsInstancesList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────┬────────────────────────────┬────────────────────────────┬──────────────────────────┬──────────────────────────┐
        │             ID             │       Label        │         Extension          │          Release           │         Created          │         Updated          │
        ├────────────────────────────┼────────────────────┼────────────────────────────┼────────────────────────────┼──────────────────────────┼──────────────────────────┤
        │ inst-1                     │ My Instance        │ ext-1                      │ rel-1                      │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │
        └────────────────────────────┴────────────────────┴────────────────────────────┴────────────────────────────┴──────────────────────────┴──────────────────────────┘
      "
    `)
  })

  it('reports when there are no instances', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([])

    const {stdout} = await captureOutput(async () => ExtensionsInstancesList.run([]))
    expect(stdout).toEqual(`No extension instances found.\n`)
  })

  it('passes the hub id to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([sampleInstance])

    await captureOutput(async () => ExtensionsInstancesList.run([]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({hubId: 'hub-123'})
  })

  it('returns the instances as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([sampleInstance])

    const {result} = await captureOutput<ExtensionInstance[]>(async () => ExtensionsInstancesList.run(['--json']))

    expect(result).to.deep.equal([sampleInstance])
  })
})
