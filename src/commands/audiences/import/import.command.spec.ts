import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import AudiencesImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), stat: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({confirm: vi.fn(), input: vi.fn()}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

const existingAudienceId = 'aud-existing'

type AudienceNode = {ageRangeMax: number; ageRangeMin: number; gender: string; id: string; label: string}

function jsonResponse(data: unknown): {json: () => Promise<unknown>; ok: boolean; status: number; statusText: string} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

/** Responds to the audience list query and the create/update mutations. */
function mockFetch(existing: AudienceNode[] = []): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListContentGenerationAudiences')) {
      return jsonResponse({
        node: {
          contentGenerationAudiences: {
            edges: existing.map((node) => ({node})),
            pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
          },
        },
      })
    }

    if (query.includes('UpdateContentGenerationAudience')) {
      return jsonResponse({updateContentGenerationAudience: {id: existingAudienceId}})
    }

    return jsonResponse({createContentGenerationAudience: {id: 'aud-new'}})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('audiences import', () => {
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    importFileContent = [
      JSON.stringify({ageRangeMax: 40, ageRangeMin: 20, gender: 'ALL', label: 'New audience'}),
      JSON.stringify({ageRangeMax: 60, ageRangeMin: 30, gender: 'ALL', label: 'Existing audience'}),
    ].join('\n')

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
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  const setProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => AudiencesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new audiences and updates existing ones matched by label', async () => {
    setProfile()
    const fetchMock = mockFetch([
      {ageRangeMax: 60, ageRangeMin: 30, gender: 'ALL', id: existingAudienceId, label: 'Existing audience'},
    ])

    const {stdout} = await captureOutput(async () => AudiencesImport.run(['--file', './export.jsonl', '--force']))

    expect(stdout).to.contain('1 created, 1 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('CreateContentGenerationAudience'))).toEqual(true)
    expect(mutations.some((q) => q.includes('UpdateContentGenerationAudience'))).toEqual(true)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('previews with --dry-run without calling any mutation', async () => {
    setProfile()
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () => AudiencesImport.run(['--file', './export.jsonl', '--dry-run']))

    expect(stdout).to.contain('Dry run — 2 created, 0 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(
      mutations.some(
        (q) => q.includes('CreateContentGenerationAudience') || q.includes('UpdateContentGenerationAudience'),
      ),
    ).toEqual(false)
  })
})
