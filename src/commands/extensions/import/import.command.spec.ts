import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {GenericImportSummary} from '../../../base-commands/import-base-command.js'
import type {Extension} from '../../../types/extensions.js'

import {confirm} from '../../../lib/prompts.js'
import ExtensionsImport from './import.command.js'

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
const confirmMock = vi.mocked(confirm)
const originalRun = ExtensionsImport.run.bind(ExtensionsImport)

async function runWithLogFile(argv: string[]): Promise<GenericImportSummary> {
  const result = await originalRun([...argv, '--log-file', '/tmp/workforce-cli-extensions-import.log'])
  return result
}

function hubExtension(overrides: Partial<Extension> & {id: string; label: string}): Extension {
  return {
    cmsHub: {id: 'hub-123'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: 'An example extension',
    icon: 'https://example.com/icon.png',
    organization: {id: 'org-1'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    url: 'https://example.com',
    visibility: 'PRIVATE',
    ...overrides,
  }
}

function exportedExtension(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    description: 'An example extension',
    icon: 'https://example.com/icon.png',
    label: 'My extension',
    url: 'https://example.com',
    visibility: 'PRIVATE',
    ...overrides,
  }
}

type Routes = {
  created?: Extension
  existing?: Extension[]
  updated?: Extension
}

function mockRoutedFetch(routes: Routes): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('ListExtensions')) {
        data = {
          node: {
            extensions: {
              edges: (routes.existing ?? []).map((node) => ({node})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('CreateExtension')) {
        data = {createExtension: routes.created ?? hubExtension({id: 'ext-new', label: 'My extension'})}
      } else if (query.includes('UpdateExtension')) {
        data = {updateExtension: routes.updated ?? hubExtension({id: 'ext-1', label: 'My extension'})}
      } else if (query.includes('listOrgHubs')) {
        data = {viewer: {organizations: {edges: []}}}
      } else {
        data = {}
      }

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

function fetchCallsMatching(substring: string): unknown[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.filter(([, init]) => (init as {body: string}).body.includes(substring))
}

describe('extensions import', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ExtensionsImport, 'run').mockImplementation(runWithLogFile as typeof ExtensionsImport.run)

    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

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
    vi.restoreAllMocks()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension()]), '--force']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when the file contains no extensions', async () => {
    withProfile()
    mockRoutedFetch({})

    const {error} = await captureOutput(async () => ExtensionsImport.run(['--file', '[]', '--force']))
    expect(error?.message).to.contain('No extensions found')
  })

  it('creates a new extension and returns a summary', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension()]), '--force']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(1)
  })

  it('applies the source visibility on create via a follow-up update', async () => {
    withProfile()
    mockRoutedFetch({
      created: hubExtension({id: 'ext-new', label: 'My extension', visibility: 'PRIVATE'}),
      existing: [],
      updated: hubExtension({id: 'ext-new', label: 'My extension', visibility: 'UNLISTED'}),
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension({visibility: 'UNLISTED'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(1)

    const updateCalls = fetchCallsMatching('UpdateExtension') as Array<[string, {body: string}]>
    expect(updateCalls).to.have.length(1)
    expect(updateCalls[0][1].body).to.contain('UNLISTED')
  })

  it('does not issue a follow-up update when the created visibility already matches', async () => {
    withProfile()
    mockRoutedFetch({
      created: hubExtension({id: 'ext-new', label: 'My extension', visibility: 'PRIVATE'}),
      existing: [],
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension({visibility: 'PRIVATE'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(1)
    expect(fetchCallsMatching('UpdateExtension')).to.have.length(0)
  })

  it('updates an existing extension in place', async () => {
    withProfile()
    mockRoutedFetch({existing: [hubExtension({id: 'ext-1', label: 'My extension'})]})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension()]), '--force']),
    )

    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.created).to.equal(0)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
    expect(fetchCallsMatching('UpdateExtension')).to.have.length(1)
  })

  it('does not mutate anything on a dry run', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension()]), '--dry-run', '--force']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
  })

  it('aborts when the user declines the confirmation', async () => {
    withProfile()
    mockRoutedFetch({existing: []})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension()])]),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
  })

  it('skips all extensions sharing a label duplicated in the import file', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const importFile = [
      exportedExtension({id: 'ext-a', label: 'My extension'}),
      exportedExtension({id: 'ext-b', label: 'My extension'}),
    ]

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify(importFile), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
    expect(fetchCallsMatching('UpdateExtension')).to.have.length(0)
  })

  it('skips an extension whose label is duplicated in the existing hub data', async () => {
    withProfile()
    mockRoutedFetch({
      existing: [
        hubExtension({id: 'ext-1', label: 'My extension'}),
        hubExtension({id: 'ext-2', label: 'My extension'}),
      ],
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension({label: 'My extension'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
    expect(fetchCallsMatching('UpdateExtension')).to.have.length(0)
  })

  it('reuses rather than updates an extension owned by another hub', async () => {
    withProfile()
    mockRoutedFetch({
      existing: [hubExtension({cmsHub: {id: 'other-hub'}, id: 'ext-1', label: 'My extension'})],
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      ExtensionsImport.run(['--file', JSON.stringify([exportedExtension({label: 'My extension'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(fetchCallsMatching('CreateExtension')).to.have.length(0)
    expect(fetchCallsMatching('UpdateExtension')).to.have.length(0)
  })
})
