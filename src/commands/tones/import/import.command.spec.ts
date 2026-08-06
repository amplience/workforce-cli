import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import TonesImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), stat: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({confirm: vi.fn(), input: vi.fn()}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

const existingToneId = 'tone-existing'

/** Responds to the tone list query and the create/update mutations. */
function mockFetch(
  existingTones: Array<{description: string; id: string; label: string}> = [],
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('GetContentGenerationTones')) {
      return jsonResponse({
        node: {
          contentGenerationTones: {
            edges: existingTones.map((node) => ({node})),
            pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
          },
        },
      })
    }

    if (query.includes('UpdateContentGenerationTone')) {
      return jsonResponse({updateContentGenerationTone: {id: existingToneId}})
    }

    return jsonResponse({createContentGenerationTone: {id: 'tone-new'}})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function jsonResponse(data: unknown): {json: () => Promise<unknown>; ok: boolean; status: number; statusText: string} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

describe('tones import', () => {
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    importFileContent = [
      JSON.stringify({description: 'A brand new voice', label: 'New tone'}),
      JSON.stringify({description: 'Updated description', label: 'Existing tone'}),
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
    const {error} = await captureOutput(async () => TonesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new tones and updates existing ones matched by label', async () => {
    setProfile()
    const fetchMock = mockFetch([{description: 'Existing description', id: existingToneId, label: 'Existing tone'}])

    const {stdout} = await captureOutput(async () => TonesImport.run(['--file', './export.jsonl', '--force']))

    expect(stdout).to.contain('1 created, 1 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('CreateContentGenerationTone'))).toEqual(true)
    expect(mutations.some((q) => q.includes('UpdateContentGenerationTone'))).toEqual(true)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('previews with --dry-run without calling any mutation', async () => {
    setProfile()
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () => TonesImport.run(['--file', './export.jsonl', '--dry-run']))

    expect(stdout).to.contain('Dry run — 2 created, 0 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(
      mutations.some((q) => q.includes('CreateContentGenerationTone') || q.includes('UpdateContentGenerationTone')),
    ).toEqual(false)
  })
})
