import {captureOutput} from '@oclif/test'
import {readdir, readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {DependencyImportSummary} from '../../../../types/import.js'

import {confirm} from '../../../../lib/prompts.js'
import ExtensionsInstancesImport from './import.command.js'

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
const originalRun = ExtensionsInstancesImport.run.bind(ExtensionsInstancesImport)

async function runWithLogFile(argv: string[]): Promise<DependencyImportSummary> {
  const result = await originalRun([...argv, '--log-file', '/tmp/workforce-cli-extension-instances-import.log'])
  return result
}

const existingInstanceId = 'inst-existing'

function okResponse(data: unknown): {
  json: () => Promise<{data: unknown}>
  ok: boolean
  status: number
  statusText: string
} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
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

/** A single instance whose release has the given id and createdDate (for ordering tests). */
function withRelease(label: string, id: string, createdDate: string): Record<string, unknown> {
  return makeInstance(label, {
    extensionRelease: {
      createdDate,
      deprecated: false,
      draft: true,
      envSchema: {},
      id,
      label: `v-${id}`,
      latest: false,
      releaseNotes: null,
      sourceFiles: [],
      updatedDate: createdDate,
    },
  })
}

/** Responds to the instances list query and the create/update mutations. */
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
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})
    vi.clearAllMocks()
    vi.spyOn(ExtensionsInstancesImport, 'run').mockImplementation(
      runWithLogFile as typeof ExtensionsInstancesImport.run,
    )
    confirmMock.mockResolvedValue(true)

    vi.stubEnv('COLUMNS', '200')
    importFileContent = makeJsonl()

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return storedProfiles
      }

      if (requested.endsWith('export.jsonl') || requested.endsWith('export.json')) {
        return importFileContent
      }

      // --dependencies-dir defaults to an empty directory unless a test serves its own files.
      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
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
    const {error} = await captureOutput(async () => ExtensionsInstancesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new instances (using the import ids) and updates existing ones matched by extension id + label', async () => {
    withProfile()
    const fetchMock = mockFetch()

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.skipped).to.equal(0)
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(true)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(true)
  })

  it('makes no mutations in dry-run mode', async () => {
    withProfile()
    const fetchMock = mockFetch()

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(confirmMock).not.toHaveBeenCalled()

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('errors when the file contains no instances', async () => {
    withProfile()
    importFileContent = '[]'
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.json', '--dependencies-dir', './deps', '--force']),
    )

    expect(error?.message).to.contain('No extension instances found')
  })

  it('processes imported instances in source order', async () => {
    withProfile()

    importFileContent = [
      withRelease('Instance C', 'rel-3', '2025-09-01T00:00:00.000Z'),
      withRelease('Instance A', 'rel-1', '2025-01-01T00:00:00.000Z'),
      withRelease('Instance B', 'rel-2', '2025-06-01T00:00:00.000Z'),
    ]
      .map((instance) => JSON.stringify(instance))
      .join('\n')

    mockFetch()

    const {stderr} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    const posA = stderr.indexOf('Instance A')
    const posB = stderr.indexOf('Instance B')
    const posC = stderr.indexOf('Instance C')
    expect(posC).toBeLessThan(posA)
    expect(posA).toBeLessThan(posB)
  })

  it('skips all instances sharing an extension id + label duplicated in the import file', async () => {
    withProfile()
    const fetchMock = mockFetch()

    importFileContent = [makeInstance('Dup', {id: 'inst-a'}), makeInstance('Dup', {id: 'inst-b'})]
      .map((instance) => JSON.stringify(instance))
      .join('\n')

    const {result, stderr} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.skipped).to.equal(2)
    expect(stderr).to.contain('Skipped extension instance "Dup"')
    expect(stderr).to.contain('appears more than once in the import')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('skips new and existing instances whose env still has a secret placeholder', async () => {
    withProfile()
    const fetchMock = mockFetch()
    const env = {API_KEY: '{{WORKFORCE_CLI:EXTENSIONS:My Extension:v1.0.0:Instance:API_KEY}}'}

    importFileContent = [makeInstance('Existing Instance', {env}), makeInstance('New Instance', {env})]
      .map((instance) => JSON.stringify(instance))
      .join('\n')

    const {result, stdout} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.skipped).to.equal(2)
    expect(stdout).to.contain('Placeholder secret in env')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('CreateExtensionInstance'))).toBe(false)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('skips an instance whose extension id + label is duplicated in the existing hub data', async () => {
    withProfile()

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

      return okResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)

    importFileContent = JSON.stringify([makeInstance('Existing Instance')])

    const {result, stderr} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.skipped).to.equal(1)
    expect(stderr).to.contain('Skipped extension instance "Existing Instance"')
    expect(stderr).to.contain('matches more than one existing')

    const operations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(operations.some((query) => query.includes('UpdateExtensionInstance'))).toBe(false)
  })

  it('requires --dependencies-dir when --with-dependencies is used non-interactively', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--with-dependencies', '--force']),
    )

    expect(error?.message).to.contain('--dependencies-dir')
  })

  it('requires --dependencies-dir even without --with-dependencies', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(error?.message).to.contain('--dependencies-dir')
  })

  it('reports unresolved dependencies and renders a summary table (dry run)', async () => {
    withProfile()
    mockFetch()

    const extRefId = Buffer.from('Extension:src-ext').toString('base64')
    const relRefId = Buffer.from('ExtensionRelease:src-rel').toString('base64')

    importFileContent = JSON.stringify([
      makeInstance('New Instance', {extension: {id: extRefId}, extensionRelease: {id: relRefId}}),
    ])

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      // The dependency directory is empty, so every referenced dependency is unresolved.
      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {result, stderr, stdout} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--dry-run',
      ]),
    )

    expect(stderr).to.contain('Skipped extension instance "New Instance"')
    expect(stderr).to.contain(`extension "${extRefId}" (not found in the dependency files)`)
    expect(stderr).to.contain(`extension-release "${relRefId}" (not found in the dependency files)`)
    expect(stdout).to.contain('Import summary (dry run)')
    expect(result?.dryRun).to.equal(true)
  })

  it('skips entities with unresolved dependencies outside a dry run', async () => {
    withProfile()
    mockFetch()

    const extRefId = Buffer.from('Extension:src-ext').toString('base64')
    const relRefId = Buffer.from('ExtensionRelease:src-rel').toString('base64')

    importFileContent = JSON.stringify([
      makeInstance('New Instance', {extension: {id: extRefId}, extensionRelease: {id: relRefId}}),
    ])

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, result, stdout} = await captureOutput<DependencyImportSummary>(async () =>
      ExtensionsInstancesImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
      ]),
    )

    expect(error).to.equal(undefined)
    expect(result?.counts.skipped).to.equal(1)
    expect(result?.counts.created).to.equal(0)
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(stdout).to.match(/│ extension instance\s+│[^\n]*\n\s*│ New Instance\s+│ [^\n]+│/)
  })
})
