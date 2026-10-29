import {captureOutput} from '@oclif/test'
import {readdir, readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {DependencyImportSummary} from '../../../../base-commands/import-base-command.js'

import {confirm} from '../../../../lib/prompts.js'
import ExtensionsReleasesImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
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
const readdirMock = vi.mocked(readdir)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)
const originalRun = ExtensionsReleasesImport.run.bind(ExtensionsReleasesImport)

async function runWithLogFile(argv: string[]): Promise<DependencyImportSummary> {
  return originalRun([...argv, '--log-file', '/tmp/workforce-cli-extension-releases-import.log'])
}

function okResponse(data: unknown): {
  json: () => Promise<{data: unknown}>
  ok: boolean
  status: number
  statusText: string
} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

function enoent(): NodeJS.ErrnoException {
  const error = new Error('ENOENT') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  return error
}

function globalId(kind: string, key: string): string {
  return Buffer.from(`${kind}:${key}`).toString('base64')
}

function makeRelease(label: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draft: true,
    extension: {id: 'ext-1'},
    id: `rel-${label}`,
    label,
    latest: false,
    releaseNotes: null,
    sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    ...overrides,
  }
}

function makeJsonl(): string {
  return [makeRelease('Existing Release'), makeRelease('New Release')]
    .map((release) => JSON.stringify(release))
    .join('\n')
}

/** Responds to the per-extension releases list query and the create/update mutations. */
function mockFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListExtensionReleases')) {
      return okResponse({
        node: {
          releases: {
            edges: [{node: {extension: {id: 'ext-1'}, id: 'rel-existing', label: 'Existing Release'}}],
            pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
          },
        },
      })
    }

    if (query.includes('UpdateExtensionRelease')) {
      return okResponse({updateExtensionRelease: {id: 'rel-existing'}})
    }

    if (query.includes('CreateExtensionRelease')) {
      return okResponse({createExtensionRelease: {id: 'rel-new'}})
    }

    return okResponse({})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('extensions releases import', () => {
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(ExtensionsReleasesImport, 'run').mockImplementation(runWithLogFile as typeof ExtensionsReleasesImport.run)
    confirmMock.mockResolvedValue(true)

    vi.stubEnv('COLUMNS', '200')
    importFileContent = makeJsonl()

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          throw enoent()
        }

        return storedProfiles
      }

      if (requested.endsWith('export.jsonl') || requested.endsWith('export.json')) {
        return importFileContent
      }

      // --dependencies-dir defaults to an empty directory unless a test serves its own files.
      throw enoent()
    })

    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readdirMock.mockResolvedValue([])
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
    const {error} = await captureOutput(async () => ExtensionsReleasesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new releases (using the import ids) and updates existing ones matched by extension + label', async () => {
    withProfile()
    const fetchMock = mockFetch()

    const {result, stderr} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.skipped).to.equal(0)
    expect(stderr).to.contain('Updated extension release "Existing Release"')
    expect(stderr).to.contain('Created extension release "New Release"')
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('UpdateExtensionRelease'))).toBe(true)
    expect(operations.some((query) => query.includes('CreateExtensionRelease'))).toBe(true)
  })

  it('makes no mutations in dry-run mode', async () => {
    withProfile()
    const fetchMock = mockFetch()

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionRelease'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionRelease'))).toBe(false)
  })

  it('errors when the file contains no releases', async () => {
    withProfile()
    importFileContent = '[]'
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesImport.run(['--file', './export.json', '--dependencies-dir', './deps', '--force']),
    )

    expect(error?.message).to.contain('No extension releases found')
  })

  it('skips all releases sharing an extension + label duplicated in the import file', async () => {
    withProfile()
    const fetchMock = mockFetch()

    importFileContent = [makeRelease('Dup', {id: 'rel-a'}), makeRelease('Dup', {id: 'rel-b'})]
      .map((release) => JSON.stringify(release))
      .join('\n')

    const {result, stderr} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.skipped).to.equal(2)
    expect(stderr).to.contain('Skipped extension release "Dup"')
    expect(stderr).to.contain('appears more than once in the import')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionRelease'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionRelease'))).toBe(false)
  })

  it('requires --dependencies-dir when --with-dependencies is used non-interactively', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--with-dependencies', '--force']),
    )

    expect(error?.message).to.contain('--dependencies-dir')
  })

  it('requires --dependencies-dir even without --with-dependencies', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(error?.message).to.contain('--dependencies-dir')
  })

  it('matches and creates the target-hub extension by label, then remaps the release onto it', async () => {
    withProfile()

    const srcExtId = globalId('Extension', 'src-ext')
    importFileContent = JSON.stringify([makeRelease('v1.0.0', {extension: {id: srcExtId}, id: 'src-rel-1'})])

    const extensionsJsonl = JSON.stringify({id: srcExtId, label: 'My Extension'})

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('extensions.jsonl')) {
        return extensionsJsonl
      }

      if (requested.includes('deps')) {
        throw enoent()
      }

      return importFileContent
    })

    const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      if (query.includes('ListExtensions')) {
        return okResponse({node: {extensions: {edges: [], pageInfo: {endCursor: null, hasNextPage: false}}}})
      }

      if (query.includes('ListExtensionReleases')) {
        return okResponse({node: {releases: {edges: [], pageInfo: {endCursor: null, hasNextPage: false}}}})
      }

      if (query.includes('CreateExtensionRelease')) {
        return okResponse({createExtensionRelease: {id: 'target-rel-1'}})
      }

      if (query.includes('CreateExtension')) {
        return okResponse({createExtension: {id: 'target-ext-1', label: 'My Extension'}})
      }

      return okResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsReleasesImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
      ]),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.dependencies.extension?.created).to.equal(1)

    const releaseCreateCall = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('CreateExtensionRelease'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(releaseCreateCall[1].body) as {variables: {extensionId: string}}
    expect(variables.extensionId).to.equal('target-ext-1')
  })

  it('resolves the release extension by label against the target hub without --with-dependencies', async () => {
    withProfile()

    const srcExtId = globalId('Extension', 'src-ext')
    importFileContent = JSON.stringify([makeRelease('v1.0.0', {extension: {id: srcExtId}, id: 'src-rel-1'})])

    const extensionsJsonl = JSON.stringify({id: srcExtId, label: 'My Extension'})

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('extensions.jsonl')) {
        return extensionsJsonl
      }

      if (requested.includes('deps')) {
        throw enoent()
      }

      return importFileContent
    })

    const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      if (query.includes('ListExtensions')) {
        return okResponse({
          node: {
            extensions: {
              edges: [{node: {cmsHub: {id: 'hub-123'}, id: 'target-ext-1', label: 'My Extension'}}],
              pageInfo: {endCursor: null, hasNextPage: false},
            },
          },
        })
      }

      if (query.includes('ListExtensionReleases')) {
        return okResponse({node: {releases: {edges: [], pageInfo: {endCursor: null, hasNextPage: false}}}})
      }

      if (query.includes('CreateExtensionRelease')) {
        return okResponse({createExtensionRelease: {id: 'target-rel-1'}})
      }

      return okResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    // The matching extension is only looked up, never created or updated.
    const extensionMutations = fetchMock.mock.calls
      .map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
      .filter((query) => query.includes('CreateExtension(') || query.includes('UpdateExtension('))
    expect(extensionMutations).to.have.length(0)

    const releaseCreateCall = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('CreateExtensionRelease'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(releaseCreateCall[1].body) as {variables: {extensionId: string}}
    expect(variables.extensionId).to.equal('target-ext-1')
  })

  it('errors when a referenced extension has no match on the target hub without --with-dependencies', async () => {
    withProfile()

    const srcExtId = globalId('Extension', 'src-ext')
    importFileContent = JSON.stringify([makeRelease('v1.0.0', {extension: {id: srcExtId}, id: 'src-rel-1'})])

    const extensionsJsonl = JSON.stringify({id: srcExtId, label: 'My Extension'})

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('extensions.jsonl')) {
        return extensionsJsonl
      }

      if (requested.includes('deps')) {
        throw enoent()
      }

      return importFileContent
    })

    mockFetch()

    const {error, stdout} = await captureOutput(async () =>
      ExtensionsReleasesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped due to unresolved dependencies:')
  })
})
