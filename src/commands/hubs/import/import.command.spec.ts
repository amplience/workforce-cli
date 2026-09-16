import {captureOutput} from '@oclif/test'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {AllStagesImportSummary} from '../../../base-commands/import-base-command.js'

import {confirm} from '../../../lib/prompts.js'
import HubsImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, readFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const confirmMock = vi.mocked(confirm)

function enoent(): NodeJS.ErrnoException {
  return Object.assign(new Error('ENOENT: no such file'), {code: 'ENOENT'})
}

function fetchCallsMatching(substring: string): unknown[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.filter(([, init]) => (init as {body: string}).body.includes(substring))
}

/** Responds to the tone and audience list/create GraphQL operations used by the two entity kinds under test. */
function mockFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('GetContentGenerationTones')) {
        data = {
          node: {
            contentGenerationTones: {
              edges: [],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('CreateContentGenerationTone')) {
        data = {createContentGenerationTone: {description: 'Warm', id: 'tone-new', label: 'Friendly'}}
      } else if (query.includes('ListContentGenerationAudiences')) {
        data = {
          node: {
            contentGenerationAudiences: {
              edges: [],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('CreateContentGenerationAudience')) {
        data = {
          createContentGenerationAudience: {
            ageRangeMax: 34,
            ageRangeMin: 18,
            gender: 'all',
            id: 'aud-new',
            label: 'Young Adults',
          },
        }
      } else {
        data = {}
      }

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

describe('hubs import', () => {
  let storedProfiles: string | undefined
  let toneFile: string | undefined
  let audienceFile: string | undefined
  let logDir: string

  beforeEach(async () => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    logDir = await mkdtemp(path.join(tmpdir(), 'hubs-import-'))

    readFileMock.mockImplementation(async (filePath) => {
      const p = String(filePath)
      if (p.endsWith('credentials.json')) {
        if (storedProfiles === undefined) throw enoent()
        return storedProfiles
      }

      if (p.endsWith('tones.jsonl')) {
        if (toneFile === undefined) throw enoent()
        return toneFile
      }

      if (p.endsWith('audiences.jsonl')) {
        if (audienceFile === undefined) throw enoent()
        return audienceFile
      }

      throw enoent()
    })
  })

  afterEach(async () => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
    toneFile = undefined
    audienceFile = undefined
    await rm(logDir, {force: true, recursive: true})
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  const logFile = (): string => path.join(logDir, 'import.log')

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => HubsImport.run(['--dir', './backup', '--log-file', logFile()]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when --dir is missing and the terminal is non-interactive', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () => HubsImport.run(['--log-file', logFile()]))
    expect(error?.message).to.contain('The --dir flag is required')
  })

  it('errors when the directory contains no recognized entity files', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile()]),
    )
    expect(error?.message).to.contain('No entities found in ./backup')
  })

  it('imports entities across multiple kinds and returns a summary', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
    audienceFile = JSON.stringify({ageRangeMax: 34, ageRangeMin: 18, gender: 'all', label: 'Young Adults'})

    const {result} = await captureOutput<AllStagesImportSummary>(async () =>
      HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile(), '--json']),
    )

    expect(result?.total).to.equal(2)
    expect(result?.counts.tone?.created).to.equal(1)
    expect(result?.counts.audience?.created).to.equal(1)
  })

  it('does not mutate anything in a dry run', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})

    const {result} = await captureOutput<AllStagesImportSummary>(async () =>
      HubsImport.run(['--dir', './backup', '--dry-run', '--log-file', logFile(), '--json']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.tone?.created).to.equal(1)
    expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
  })

  it('aborts without importing when the confirmation is declined', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      HubsImport.run(['--dir', './backup', '--log-file', logFile()]),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
  })
})
