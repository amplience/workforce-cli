import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import AIModelsImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), stat: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({confirm: vi.fn(), input: vi.fn()}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

function jsonResponse(data: unknown): {json: () => Promise<unknown>; ok: boolean; status: number; statusText: string} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

/** Responds to the models list query and the enable/disable mutations. */
function mockFetch(existing: Array<{enabled: boolean; id: string}> = []): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('GetContentGenerationModels')) {
      return jsonResponse({
        node: {
          contentGenerationModels: existing.map(({enabled, id}) => ({enabled, model: {id}})),
        },
      })
    }

    if (query.includes('EnableContentGenerationModel')) {
      return jsonResponse({enableContentGenerationModel: true})
    }

    return jsonResponse({disableContentGenerationModel: true})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('ai-models import', () => {
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    importFileContent = [JSON.stringify({enabled: true, id: 'model-1'})].join('\n')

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
    const {error} = await captureOutput(async () => AIModelsImport.run(['--file', './models.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('enables a model whose imported state differs, matched by id', async () => {
    setProfile()
    const fetchMock = mockFetch([{enabled: false, id: 'model-1'}])

    const {stdout} = await captureOutput(async () => AIModelsImport.run(['--file', './models.jsonl', '--force']))

    expect(stdout).to.contain('0 created, 1 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('EnableContentGenerationModel'))).toEqual(true)
  })

  it('skips a model that is not available on the hub', async () => {
    setProfile()
    mockFetch([])

    const {stdout} = await captureOutput(async () => AIModelsImport.run(['--file', './models.jsonl', '--force']))

    expect(stdout).to.contain('0 created, 0 updated, 1 skipped, 0 failed')
  })

  it('previews with --dry-run without calling any mutation', async () => {
    setProfile()
    const fetchMock = mockFetch([{enabled: false, id: 'model-1'}])

    const {stdout} = await captureOutput(async () => AIModelsImport.run(['--file', './models.jsonl', '--dry-run']))

    expect(stdout).to.contain('Dry run — 0 created, 1 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(
      mutations.some((q) => q.includes('EnableContentGenerationModel') || q.includes('DisableContentGenerationModel')),
    ).toEqual(false)
  })
})
