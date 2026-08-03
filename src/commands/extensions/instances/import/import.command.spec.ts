import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../../lib/prompts.js'
import ExtensionsInstancesImport from './import.command.js'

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
const confirmMock = vi.mocked(confirm)

const existingInstanceId = 'inst-existing'

function okResponse(data: unknown): {
  json: () => Promise<{data: unknown}>
  ok: boolean
  status: number
  statusText: string
} {
  return {
    json: async () => ({data}),
    ok: true,
    status: 200,
    statusText: 'OK',
  }
}

function makeInstance(label: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    cmsHub: {id: 'source-hub', label: 'Source', name: 'source'},
    createdBy: {email: 'user@example.com', id: 'user-1', name: 'User'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: 'Instance description',
    env: {key: 'value'},
    extension: {
      cmsHub: {id: 'source-hub', userPermissions: ['READ']},
      createdDate: '2025-01-01T00:00:00.000Z',
      description: 'An extension',
      icon: null,
      id: 'ext-1',
      label: 'My Extension',
      updatedDate: '2025-06-01T00:00:00.000Z',
      url: 'https://example.com',
      visibility: 'PUBLIC',
    },
    extensionRelease: {
      createdDate: '2025-06-01T00:00:00.000Z',
      deprecated: false,
      draft: true,
      envSchema: {},
      id: 'rel-1',
      label: 'v1.0.0',
      latest: true,
      releaseNotes: null,
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
      updatedDate: '2025-06-01T00:00:00.000Z',
    },
    id: `inst-${label}`,
    label,
    organization: {id: 'org-1', label: 'Org', name: 'org'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    ...extra,
  }
}

function makeJsonl(): string {
  return [makeInstance('Existing Instance'), makeInstance('New Instance')]
    .map((instance) => JSON.stringify(instance))
    .join('\n')
}

// Responds to the list query (used to discover existing instances) and to the
// create/update mutations based on the GraphQL operation in the request body.
function mockFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListExtensionInstances')) {
      return okResponse({
        node: {
          extensionInstances: [
            {
              extension: {id: 'ext-1'},
              extensionRelease: {id: 'rel-1'},
              id: existingInstanceId,
              label: 'Existing Instance',
            },
          ],
        },
      })
    }

    if (query.includes('UpdateExtensionInstance')) {
      return okResponse({updateExtensionInstance: {id: existingInstanceId}})
    }

    if (query.includes('CreateExtensionInstance')) {
      return okResponse({createExtensionInstance: {id: 'inst-new'}})
    }

    return okResponse({})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('extensions instances import', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    importFileContent = makeJsonl()

    readFileMock.mockImplementation(async (path) => {
      if (!String(path).endsWith('credentials.json')) {
        return importFileContent
      }

      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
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
    const {error} = await captureOutput(async () => ExtensionsInstancesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new instances and updates existing ones matched by label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()

    const {stderr, stdout} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Importing 2 instances from "./export.jsonl"...



        ┌────────────────┬───────────────────────────────────────────┐
        │ Import summary │                                           │
        ├────────────────┼───────────────────────────────────────────┤
        │ Total          │ 2                                         │
        ├────────────────┼───────────────────────────────────────────┤
        │ Instances      │ 0 created, 1 updated, 1 skipped, 0 failed │
        └────────────────┴───────────────────────────────────────────┘
      "
    `)
    expect(stderr).to.contain('Updated instance "Existing Instance"')
    expect(stderr).to.contain('Skipped instance "New Instance"')
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(true)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
  })

  it('makes no mutations in dry-run mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dry-run']),
    )

    expect(stdout).to.contain('Dry run — no changes were made')
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('errors when the file contains no instances', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    importFileContent = '[]'
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.json', '--force']),
    )

    expect(error?.message).to.contain('No extension instances found')
  })

  it('processes instances ordered by release createdDate ascending', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    // File has instances in reverse release-date order; expect them processed oldest-first.
    importFileContent = [
      makeInstance('Instance C', {
        extensionRelease: {
          createdDate: '2025-09-01T00:00:00.000Z',
          deprecated: false,
          draft: true,
          envSchema: {},
          id: 'rel-3',
          label: 'v3.0.0',
          latest: true,
          releaseNotes: null,
          sourceFiles: [],
          updatedDate: '2025-09-01T00:00:00.000Z',
        },
      }),
      makeInstance('Instance A', {
        extensionRelease: {
          createdDate: '2025-01-01T00:00:00.000Z',
          deprecated: false,
          draft: true,
          envSchema: {},
          id: 'rel-1',
          label: 'v1.0.0',
          latest: false,
          releaseNotes: null,
          sourceFiles: [],
          updatedDate: '2025-01-01T00:00:00.000Z',
        },
      }),
      makeInstance('Instance B', {
        extensionRelease: {
          createdDate: '2025-06-01T00:00:00.000Z',
          deprecated: false,
          draft: true,
          envSchema: {},
          id: 'rel-2',
          label: 'v2.0.0',
          latest: false,
          releaseNotes: null,
          sourceFiles: [],
          updatedDate: '2025-06-01T00:00:00.000Z',
        },
      }),
    ]
      .map((i) => JSON.stringify(i))
      .join('\n')

    mockFetch()

    const {stderr} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--force']),
    )

    // All three are skipped (no matching extension in target hub), but their log
    // lines appear in release-date order: A (Jan) → B (Jun) → C (Sep).
    const posA = stderr.indexOf('Instance A')
    const posB = stderr.indexOf('Instance B')
    const posC = stderr.indexOf('Instance C')
    expect(posA).toBeLessThan(posB)
    expect(posB).toBeLessThan(posC)
  })

  it('skips all instances sharing a label duplicated in the import file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()

    importFileContent = [makeInstance('Dup'), makeInstance('Dup')].map((i) => JSON.stringify(i)).join('\n')

    const {stderr} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--with-dependencies', '--force']),
    )

    expect(stderr).to.contain('Skipped instance "Dup"')
    expect(stderr).to.contain('import file')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('skips instances whose extension label is referenced with conflicting ids', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()

    const extension = (id: string, label: string) => ({...makeInstance('base').extension, id, label})
    importFileContent = [
      makeInstance('Inst One', {extension: extension('ext-1', 'Shared Ext')}),
      makeInstance('Inst Two', {extension: extension('ext-2', 'Shared Ext')}),
    ]
      .map((i) => JSON.stringify(i))
      .join('\n')

    const {stderr} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--with-dependencies', '--force']),
    )

    expect(stderr).to.contain('Skipped instance "Inst One"')
    expect(stderr).to.contain('Skipped instance "Inst Two"')
    expect(stderr).to.contain('conflicting ids')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
  })

  it('skips an instance whose label is duplicated in the existing hub data', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      if (query.includes('ListExtensionInstances')) {
        return okResponse({
          node: {
            extensionInstances: [
              {extension: {id: 'ext-1'}, extensionRelease: {id: 'rel-1'}, id: 'inst-a', label: 'Existing Instance'},
              {extension: {id: 'ext-1'}, extensionRelease: {id: 'rel-1'}, id: 'inst-b', label: 'Existing Instance'},
            ],
          },
        })
      }

      if (query.includes('UpdateExtensionInstance')) {
        return okResponse({updateExtensionInstance: {id: 'inst-a'}})
      }

      return okResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    importFileContent = JSON.stringify([makeInstance('Existing Instance')])

    const {stderr} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(stderr).to.contain('Skipped instance "Existing Instance"')
    expect(stderr).to.contain('already exists on the hub')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })
})
