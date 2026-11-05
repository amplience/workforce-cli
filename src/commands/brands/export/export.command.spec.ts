import {captureOutput} from '@oclif/test'
import {readdir, readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import BrandsExport from './export.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

/** Mock fetch to return a single page of brands. */
function mockBrands(brands: Brand[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({
        data: {node: {contentGenerationBrandVoices: {edges: brands.map((node) => ({node}))}}},
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function brand(overrides: Partial<Brand> & {id: string}): Brand {
  return {
    brandName: 'Acme',
    brandRuleExclusions: [],
    brandRuleSubstitutions: [],
    brandValues: [],
    label: overrides.id,
    locale: 'en_GB',
    tone: {description: 'Warm and welcoming', id: 'tone-1', label: 'Friendly'},
    ...overrides,
  }
}

describe('brands export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readdirMock.mockRejectedValue(Object.assign(new Error('ENOENT'), {code: 'ENOENT'}))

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
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => BrandsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports brands as NDJSON by default, one per line, with the tone embedded', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = brand({id: 'first'})
    const second = brand({id: 'second', tone: null})
    mockBrands([first, second])

    const {stdout} = await captureOutput(async () => BrandsExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect(JSON.parse(lines[0])).to.deep.equal(first)
    expect(JSON.parse(lines[0]).tone).to.deep.equal({
      description: 'Warm and welcoming',
      id: 'tone-1',
      label: 'Friendly',
    })
    expect(JSON.parse(lines[1])).to.deep.equal(second)
  })

  it('exports a JSON array when --format json is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = brand({id: 'first'})
    mockBrands([first])

    const {stdout} = await captureOutput(async () => BrandsExport.run(['--format', 'json']))

    const parsed = JSON.parse(stdout) as Brand[]
    expect(parsed).to.deep.equal([first])
  })

  it('returns the exported brands as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([brand({id: 'brand-1'})])

    const {result} = await captureOutput<Brand[]>(async () => BrandsExport.run(['--json']))

    expect(result).to.have.length(1)
    expect(result?.[0].id).to.equal('brand-1')
  })

  it('writes referenced tones to the dependencies dir with --with-dependencies', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const toneId = Buffer.from('ContentGenerationTone:tone-src').toString('base64')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: {body: string}) => {
        const {query} = JSON.parse(init.body) as {query: string}
        let data: unknown
        if (query.includes('ListContentGenerationBrandVoices')) {
          data = {
            node: {
              contentGenerationBrandVoices: {
                edges: [{node: brand({id: 'b1', tone: {description: 'Warm', id: toneId, label: 'Friendly'}})}],
              },
            },
          }
        } else if (query.includes('GetContentGenerationTones')) {
          data = {
            node: {contentGenerationTones: {edges: [{node: {description: 'Warm', id: toneId, label: 'Friendly'}}]}},
          }
        } else {
          data = {}
        }

        return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
      }),
    )

    const {stderr} = await captureOutput(async () =>
      BrandsExport.run(['--with-dependencies', '--dependencies-outdir', './deps']),
    )

    const toneWrite = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('tones.jsonl'))
    expect(toneWrite, 'a tones.jsonl file should be written').to.not.equal(undefined)
    expect(String(toneWrite?.[1])).to.contain(toneId)
    expect(stderr).to.contain('Wrote 1 dependency')
  })
})
