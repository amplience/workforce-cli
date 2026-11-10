import {captureOutput} from '@oclif/test'
import {mkdtemp, readdir, readFile, rm, stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import FlowsImport from './import.command.js'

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

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const readdirMock = vi.mocked(readdir)
const statMock = vi.mocked(stat)

const existingFlowId = 'flow-existing'

/** Responds to the flow list query and the create/update mutations. */
function mockFetch(
  options: {
    existingAudiences?: Array<Record<string, unknown>>
    existingWebhooks?: Array<Record<string, unknown>>
  } = {},
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListWebhookListeners')) {
      return {
        json: async () => ({
          data: {
            node: {
              webhookListeners: {
                edges: (options.existingWebhooks ?? []).map((node) => ({node})),
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('ListContentFlows')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentFlows: {
                edges: [
                  {
                    node: {
                      createdDate: '2026-01-01T00:00:00.000Z',
                      description: 'Existing description',
                      flow: '{"nodes":[]}',
                      id: existingFlowId,
                      label: 'Existing label',
                      lastRunDate: null,
                      status: 'ACTIVE',
                      updatedDate: '2026-01-01T00:00:00.000Z',
                    },
                  },
                ],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    // The pre-import backup snapshots the existing flow by id before it is overwritten.
    if (query.includes('GetContentFlow')) {
      return {
        json: async () => ({
          data: {
            node: {
              createdDate: '2026-01-01T00:00:00.000Z',
              description: 'Existing description',
              flow: '{"nodes":[]}',
              id: existingFlowId,
              label: 'Existing label',
              lastRunDate: null,
              status: 'ACTIVE',
              updatedDate: '2026-01-01T00:00:00.000Z',
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('UpdateContentFlow')) {
      return {
        json: async () => ({data: {updateContentFlow: {id: existingFlowId}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('ListContentGenerationAudiences')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentGenerationAudiences: {
                edges: (options.existingAudiences ?? []).map((node) => ({node})),
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('CreateContentGenerationAudience')) {
      return {
        json: async () => ({
          data: {
            createContentGenerationAudience: {
              ageRangeMax: 34,
              ageRangeMin: 18,
              gender: 'all',
              id: 'audience-new',
              label: 'New audience',
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {json: async () => ({data: {createContentFlow: {id: 'flow-new'}}}), ok: true, status: 200, statusText: 'OK'}
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Two flows: one whose label matches an existing hub flow (updated) and one new (created).
function makeJsonl(): string {
  return [
    {description: 'Existing description', flow: '{"nodes":[]}', id: 'src-existing', label: 'Existing label'},
    {description: 'New description', flow: '{"nodes":[]}', id: 'src-new', label: 'New label'},
  ]
    .map((flow) => JSON.stringify(flow))
    .join('\n')
}

describe('flows import', () => {
  // The GraphQL rate limiter is a process-wide singleton with a 60s sliding window: once this
  // file's cumulative request count crosses its burst budget, later tests are genuinely paced
  // (~1s/request) rather than failing, so they need more than the default 5s test timeout.
  vi.setConfig({testTimeout: 20_000})

  let storedProfiles: string | undefined
  let importFileContent: string
  let logDir: string

  beforeEach(async () => {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})
    vi.clearAllMocks()
    importFileContent = makeJsonl()
    logDir = await mkdtemp(path.join(tmpdir(), 'flows-import-'))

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

      if (requested.endsWith('export.jsonl')) {
        return importFileContent
      }

      // --dependencies-dir defaults to an empty directory unless a test serves its own files.
      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
    })

    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    // Backup snapshotting lists the backup root - keep it off the real filesystem.
    readdirMock.mockResolvedValue([])
  })

  afterEach(async () => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
    await rm(logDir, {force: true, recursive: true})
  })

  const setProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.jsonl', '--log-file', './import.log']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new flows and updates existing ones matched by label', async () => {
    setProfile()
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stdout).to.contain('flows')
    expect(stdout).to.contain('1 created, 1 updated, 0 skipped, 0 failed')

    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('UpdateContentFlow'))).toEqual(true)
    expect(mutations.some((q) => q.includes('CreateContentFlow'))).toEqual(true)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('previews with --dry-run without calling any mutation', async () => {
    setProfile()
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--dry-run',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stdout).to.contain('Import summary (dry run)')
    expect(stdout).to.contain('1 created, 1 updated, 0 skipped, 0 failed')

    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('UpdateContentFlow') || q.includes('CreateContentFlow'))).toEqual(false)
    expect(confirm).not.toHaveBeenCalled()
  })

  it.each([
    {args: [], name: 'without --with-dependencies'},
    {args: ['--with-dependencies'], name: 'with --with-dependencies'},
  ])('skips a flow whose definition is not valid JSON and imports the rest $name', async ({args}) => {
    setProfile()
    const fetchMock = mockFetch()
    importFileContent = [
      {description: 'Broken description', flow: '{not json', id: 'src-broken', label: 'Broken label'},
      {description: 'New description', flow: '{"nodes":[]}', id: 'src-new', label: 'New label'},
    ]
      .map((flow) => JSON.stringify(flow))
      .join('\n')

    const {error, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        ...args,
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).toBeUndefined()
    expect(stdout).to.contain('1 created, 0 updated, 1 skipped, 0 failed')
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(stdout).to.contain('Broken label')

    const queries = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(queries.filter((q) => q.includes('CreateContentFlow'))).toHaveLength(1)
  })

  it('enables a newly created flow whose exported status is ENABLED', async () => {
    setProfile()
    const fetchMock = mockFetch()
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: '{"nodes":[]}',
      id: 'src-new',
      label: 'New label',
      status: 'ENABLED',
    })

    await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    const [, statusRequest] = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('setContentFlowStatus'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(statusRequest.body) as {variables: {input: {id: string; status: string}}}
    expect(variables.input).toEqual({id: 'flow-new', status: 'ENABLED'})
  })

  it('disables an updated flow whose exported status is DISABLED', async () => {
    setProfile()
    const fetchMock = mockFetch()
    importFileContent = JSON.stringify({
      description: 'Existing description',
      flow: '{"nodes":[]}',
      id: 'src-existing',
      label: 'Existing label',
      status: 'DISABLED',
    })

    await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    const [, statusRequest] = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('setContentFlowStatus'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(statusRequest.body) as {variables: {input: {id: string; status: string}}}
    expect(variables.input).toEqual({id: existingFlowId, status: 'DISABLED'})
  })

  it('does not call setContentFlowStatus when the import item has no status', async () => {
    setProfile()
    const fetchMock = mockFetch()

    await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('setContentFlowStatus'))).toEqual(false)
  })

  it('errors when --with-dependencies is used without --dependencies-dir non-interactively', async () => {
    setProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.jsonl', '--with-dependencies', '--log-file', './import.log']),
    )

    expect(error?.message).to.contain('--dependencies-dir flag is required')
    expect(input).not.toHaveBeenCalled()
  })

  it('errors when --dependencies-dir is omitted, even without --with-dependencies', async () => {
    setProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.jsonl', '--log-file', './import.log']),
    )

    expect(error?.message).to.contain('--dependencies-dir flag is required')
    expect(input).not.toHaveBeenCalled()
  })
})
