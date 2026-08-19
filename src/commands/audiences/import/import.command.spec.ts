import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {GenericImportSummary} from '../../../base-commands/import-base-command.js'
import type {Audience} from '../../../types/audiences.js'

import {confirm} from '../../../lib/prompts.js'
import AudiencesImport from './import.command.js'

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
const originalRun = AudiencesImport.run.bind(AudiencesImport)

async function runWithLogFile(argv: string[]): Promise<GenericImportSummary> {
  const result = await originalRun([
    ...argv,
    '--log-file',
    '/tmp/workforce-cli-audiences-import.log',
  ])
  return result
}

function hubAudience(overrides: Partial<Audience> & {id: string; label: string}): Audience {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: null,
    gender: 'female',
    ...overrides,
  }
}

function exportedAudience(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: 'Fashion-forward shoppers',
    gender: 'female',
    label: 'Young adults',
    ...overrides,
  }
}

type Routes = {
  created?: Audience
  existing?: Audience[]
  updated?: Audience
}

function mockRoutedFetch(routes: Routes): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('contentGenerationAudiences')) {
        data = {
          node: {
            contentGenerationAudiences: {
              edges: (routes.existing ?? []).map((node) => ({node})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('createContentGenerationAudience')) {
        data = {createContentGenerationAudience: routes.created ?? hubAudience({id: 'aud-new', label: 'Young adults'})}
      } else if (query.includes('updateContentGenerationAudience')) {
        data = {updateContentGenerationAudience: routes.updated ?? hubAudience({id: 'aud-1', label: 'Young adults'})}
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

describe('audiences import', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(AudiencesImport, 'run').mockImplementation(runWithLogFile as typeof AudiencesImport.run)

    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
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
    vi.restoreAllMocks()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience()]), '--force']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when the file contains no audiences', async () => {
    withProfile()
    mockRoutedFetch({})

    const {error} = await captureOutput(async () => AudiencesImport.run(['--file', '[]', '--force']))
    expect(error?.message).to.contain('No audiences found')
  })

  it('creates a new audience and returns a summary', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience()]), '--force']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(1)
  })

  it('updates an existing audience in place', async () => {
    withProfile()
    mockRoutedFetch({existing: [hubAudience({id: 'aud-1', label: 'Young adults'})]})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience()]), '--force']),
    )

    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.created).to.equal(0)
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationAudience')).to.have.length(1)
  })

  it('does not mutate anything on a dry run', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience()]), '--dry-run', '--force']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(0)
  })

  it('aborts when the user declines the confirmation', async () => {
    withProfile()
    mockRoutedFetch({existing: []})
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience()])]),
    )

    expect(error?.message).to.contain('Aborted')
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(0)
  })

  it('skips all audiences sharing a label duplicated in the import file', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const importFile = [
      exportedAudience({id: 'aud-a', label: 'Young adults'}),
      exportedAudience({id: 'aud-b', label: 'Young adults'}),
    ]

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      AudiencesImport.run(['--file', JSON.stringify(importFile), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationAudience')).to.have.length(0)
  })

  it('skips an audience whose label is duplicated in the existing hub data', async () => {
    withProfile()
    mockRoutedFetch({
      existing: [hubAudience({id: 'aud-1', label: 'Young adults'}), hubAudience({id: 'aud-2', label: 'Young adults'})],
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      AudiencesImport.run(['--file', JSON.stringify([exportedAudience({label: 'Young adults'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationAudience')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationAudience')).to.have.length(0)
  })
})
