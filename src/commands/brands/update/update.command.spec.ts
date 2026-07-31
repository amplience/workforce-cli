import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {confirm, input} from '../../../lib/prompts.js'
import BrandsUpdate from './update.command.js'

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
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const existing: Brand = {
  brandName: 'Acme',
  brandRuleExclusions: ['cheap'],
  brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
  brandValues: [{description: 'We are bold', label: 'Bold'}],
  id: 'brand-1',
  label: 'Acme Voice',
  locale: 'en_GB',
  tone: {id: 'tone-1', label: 'Friendly'},
}

/**
 * Mock fetch so the list query returns `brands` and the update mutation echoes
 * the merged input back as the updated brand.
 */
function mockBrands(brands: Brand[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}

      if (query.includes('updateContentGenerationBrandVoice')) {
        const input = variables.input as Partial<Brand> & {id: string}
        return {
          json: async () => ({data: {updateContentGenerationBrandVoice: {...existing, ...input, tone: null}}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      return {
        json: async () => ({
          data: {node: {contentGenerationBrandVoices: {edges: brands.map((node) => ({node}))}}},
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }),
  )
}

function updateInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const call = fetchMock.mock.calls.find(([, init]) =>
    (init as {body: string}).body.includes('updateContentGenerationBrandVoice'),
  ) as [string, {body: string}]
  const {variables} = JSON.parse(call[1].body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

function updateInputWasSent(): boolean {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.some(([, init]) =>
    (init as {body: string}).body.includes('updateContentGenerationBrandVoice'),
  )
}

describe('brands update', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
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
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => BrandsUpdate.run(['--id', 'brand-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('merges flag overrides onto the existing brand, keeping list fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    await captureOutput(async () => BrandsUpdate.run(['--id', 'brand-1', '--label', 'Renamed', '--locale', 'en_US']))

    expect(updateInput()).to.deep.equal({
      brandName: 'Acme',
      brandRuleExclusions: ['cheap'],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [{description: 'We are bold', label: 'Bold'}],
      id: 'brand-1',
      label: 'Renamed',
      locale: 'en_US',
      tone: 'tone-1',
    })
  })

  it('errors when the id does not match any brand', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    const {error} = await captureOutput(async () => BrandsUpdate.run(['--id', 'missing', '--label', 'New']))
    expect(error?.message).to.contain('No brand found with id "missing"')
  })

  it('errors when no update field is provided under --force', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    const {error} = await captureOutput(async () => BrandsUpdate.run(['--id', 'brand-1', '--force']))
    expect(error?.message).to.contain('Provide at least one field to update')
  })

  it('prompts for fields when none are supplied, keeping blanks unchanged', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    inputMock
      .mockResolvedValueOnce('Renamed') // Label
      .mockResolvedValueOnce('') // Brand name (unchanged)
      .mockResolvedValueOnce('en_US') // Locale
      .mockResolvedValueOnce('') // Tone (unchanged)

    await captureOutput(async () => BrandsUpdate.run(['--id', 'brand-1']))

    expect(updateInput()).to.include({id: 'brand-1', label: 'Renamed', locale: 'en_US', tone: 'tone-1'})
  })

  it('updates list fields from a --file body', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    const file = JSON.stringify({
      brandRuleExclusions: [],
      brandValues: [{description: 'We are new', label: 'Fresh'}],
      id: 'brand-1',
      label: 'From file',
    })

    await captureOutput(async () => BrandsUpdate.run(['--file', file]))

    expect(updateInput()).to.deep.equal({
      brandName: 'Acme',
      brandRuleExclusions: [],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [{description: 'We are new', label: 'Fresh'}],
      id: 'brand-1',
      label: 'From file',
      locale: 'en_GB',
      tone: 'tone-1',
    })
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => BrandsUpdate.run(['--id', 'brand-1', '--label', 'New']))

    expect(error?.message).to.contain('Aborted')
    expect(updateInputWasSent()).to.equal(false)
  })

  it('returns the updated brand as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([existing])

    const {result} = await captureOutput<Brand>(async () =>
      BrandsUpdate.run(['--id', 'brand-1', '--label', 'Renamed', '--json']),
    )

    expect(result?.label).to.equal('Renamed')
  })
})
