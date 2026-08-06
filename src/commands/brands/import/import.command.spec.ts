import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import BrandsImport from './import.command.js'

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

type BrandNode = {id: string; label: string; locale: string}

/** Responds to the brand and tone list queries and their create/update mutations. */
function mockFetch(existingBrands: BrandNode[] = []): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListContentGenerationBrandVoices')) {
      return jsonResponse({node: {contentGenerationBrandVoices: {edges: existingBrands.map((node) => ({node}))}}})
    }

    if (query.includes('GetContentGenerationTones')) {
      return jsonResponse({
        node: {
          contentGenerationTones: {
            edges: [],
            pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
          },
        },
      })
    }

    if (query.includes('CreateContentGenerationTone')) {
      return jsonResponse({createContentGenerationTone: {id: 'tone-tgt'}})
    }

    if (query.includes('UpdateContentGenerationBrandVoice')) {
      return jsonResponse({updateContentGenerationBrandVoice: {id: 'brand-existing'}})
    }

    return jsonResponse({createContentGenerationBrandVoice: {id: 'brand-new'}})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('brands import', () => {
  let storedProfiles: string | undefined
  let brandFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    brandFileContent = [
      JSON.stringify({label: 'New brand', locale: 'en_US'}),
      JSON.stringify({label: 'Existing brand', locale: 'en_US'}),
    ].join('\n')

    readFileMock.mockImplementation(async (path) => {
      const name = String(path)
      if (name.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return storedProfiles
      }

      if (name.includes('tones')) {
        return JSON.stringify({description: 'A voice', id: 'tone-src', label: 'Tone A'})
      }

      if (name.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return brandFileContent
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
    const {error} = await captureOutput(async () => BrandsImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new brands and updates existing ones matched by label', async () => {
    setProfile()
    const fetchMock = mockFetch([{id: 'brand-existing', label: 'Existing brand', locale: 'en_US'}])

    const {stdout} = await captureOutput(async () => BrandsImport.run(['--file', './export.jsonl', '--force']))

    expect(stdout).to.contain('1 created, 1 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('CreateContentGenerationBrandVoice'))).toEqual(true)
    expect(mutations.some((q) => q.includes('UpdateContentGenerationBrandVoice'))).toEqual(true)
  })

  it('errors when --with-dependencies is used without --dependencies-dir non-interactively', async () => {
    setProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      BrandsImport.run(['--file', './export.jsonl', '--with-dependencies']),
    )
    expect(error?.message).to.contain('--dependencies-dir flag is required')
  })

  it('imports referenced tones and remaps the brand tone id with --with-dependencies', async () => {
    setProfile()
    brandFileContent = JSON.stringify({label: 'Brand A', locale: 'en_US', tone: {id: 'tone-src'}})
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      BrandsImport.run([
        '--file',
        './import-brands.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
      ]),
    )

    expect(stdout).to.contain('Import summary')

    const calls = fetchMock.mock.calls.map(
      ([, init]) => JSON.parse((init as {body: string}).body) as {query: string; variables: unknown},
    )
    const brandCreate = calls.find((c) => c.query.includes('CreateContentGenerationBrandVoice'))
    expect(brandCreate).toBeDefined()
    expect(JSON.stringify(brandCreate?.variables)).to.contain('tone-tgt')
    expect(calls.some((c) => c.query.includes('CreateContentGenerationTone'))).toEqual(true)
  })
})
