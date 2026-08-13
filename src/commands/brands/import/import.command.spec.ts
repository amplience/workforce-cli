import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'
import type {Tone} from '../tones.service.js'
import type {BrandsImportSummary as BrandImportSummary} from './import.command.js'

import {confirm} from '../../../lib/prompts.js'
import BrandsImport from './import.command.js'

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

function hubBrand(overrides: Partial<Brand> & {id: string; label: string}): Brand {
  return {
    brandName: null,
    brandRuleExclusions: [],
    brandRuleSubstitutions: [],
    brandValues: [],
    locale: 'en_GB',
    tone: null,
    ...overrides,
  }
}

function exportedBrand(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    brandName: 'Acme',
    brandRuleExclusions: [],
    brandRuleSubstitutions: [],
    brandValues: [],
    label: 'Acme Voice',
    locale: 'en_GB',
    ...overrides,
  }
}

type Routes = {
  existingBrands?: Brand[]
  existingTones?: Tone[]
}

function mockRoutedFetch(routes: Routes): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('ListContentGenerationBrandVoices')) {
        data = {node: {contentGenerationBrandVoices: {edges: (routes.existingBrands ?? []).map((node) => ({node}))}}}
      } else if (query.includes('GetContentGenerationTones')) {
        data = {node: {contentGenerationTones: {edges: (routes.existingTones ?? []).map((node) => ({node}))}}}
      } else if (query.includes('createContentGenerationTone')) {
        data = {createContentGenerationTone: {description: 'd', id: 'tone-new', label: 'Friendly'}}
      } else if (query.includes('updateContentGenerationTone')) {
        data = {updateContentGenerationTone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}}
      } else if (query.includes('createContentGenerationBrandVoice')) {
        data = {createContentGenerationBrandVoice: hubBrand({id: 'brand-new', label: 'Acme Voice'})}
      } else if (query.includes('updateContentGenerationBrandVoice')) {
        data = {updateContentGenerationBrandVoice: hubBrand({id: 'brand-1', label: 'Acme Voice'})}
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

describe('brands import', () => {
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

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--force']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when the file contains no brands', async () => {
    withProfile()
    mockRoutedFetch({})

    const {error} = await captureOutput(async () => BrandsImport.run(['--file', '[]', '--force']))
    expect(error?.message).to.contain('No brands found')
  })

  it('creates a new brand and returns a summary', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--force']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(1)
  })

  it('updates an existing brand in place', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'})]})

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--force']),
    )

    expect(result?.updated).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(1)
  })

  it('creates missing tones only when --with-dependencies is set', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--force']),
    )

    expect(fetchCallsMatching('createContentGenerationTone')).to.have.length(1)
    expect(result?.tonesCreated).to.equal(1)
  })

  it('does not create tones without --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () => BrandsImport.run(['--file', file, '--force']))

    expect(fetchCallsMatching('createContentGenerationTone')).to.have.length(0)
    expect(result?.tonesCreated).to.equal(0)
  })

  it('updates a changed tone only when --with-dependencies is set', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'})],
      existingTones: [{description: 'Cold', id: 'tone-1', label: 'Friendly'}],
    })

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--force']),
    )

    expect(fetchCallsMatching('updateContentGenerationTone')).to.have.length(1)
    expect(fetchCallsMatching('createContentGenerationTone')).to.have.length(0)
    expect(result?.tonesUpdated).to.equal(1)
  })

  it('does not update a tone without --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'})],
      existingTones: [{description: 'Cold', id: 'tone-1', label: 'Friendly'}],
    })

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () => BrandsImport.run(['--file', file, '--force']))

    expect(fetchCallsMatching('updateContentGenerationTone')).to.have.length(0)
    expect(result?.tonesUpdated).to.equal(0)
  })

  it('skips a brand referencing a tone label duplicated on the hub', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [],
      existingTones: [
        {description: 'Cold', id: 'tone-1', label: 'Friendly'},
        {description: 'Warm', id: 'tone-2', label: 'Friendly'},
      ],
    })

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--force']),
    )

    expect(result?.skipped).to.equal(1)
    expect(result?.created).to.equal(0)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationTone')).to.have.length(0)
  })

  it('imports a brand referencing a tone label duplicated on the hub without --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [],
      existingTones: [
        {description: 'Cold', id: 'tone-1', label: 'Friendly'},
        {description: 'Warm', id: 'tone-2', label: 'Friendly'},
      ],
    })

    const file = JSON.stringify([exportedBrand({tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}})])

    const {result} = await captureOutput<BrandImportSummary>(async () => BrandsImport.run(['--file', file, '--force']))

    expect(result?.created).to.equal(1)
    expect(result?.skipped).to.equal(0)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(1)
  })

  it('skips brands referencing a tone label shared by different ids in the import file', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})

    const file = JSON.stringify([
      exportedBrand({label: 'One', tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}}),
      exportedBrand({label: 'Two', tone: {description: 'Cold', id: 'tone-2', label: 'Friendly'}}),
    ])

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--force']),
    )

    expect(result?.skipped).to.equal(2)
    expect(result?.created).to.equal(0)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('imports brands sharing a tone label backed by the same id in the import file', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: [{description: 'Warm', id: 'tone-1', label: 'Friendly'}]})

    const file = JSON.stringify([
      exportedBrand({label: 'One', tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}}),
      exportedBrand({label: 'Two', tone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}}),
    ])

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--force']),
    )

    expect(result?.created).to.equal(2)
    expect(result?.skipped).to.equal(0)
  })

  it('does not mutate anything on a dry run', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--dry-run', '--force']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('aborts when the user declines the confirmation', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => BrandsImport.run(['--file', JSON.stringify([exportedBrand()])]))

    expect(error?.message).to.contain('Aborted')
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('skips all brands sharing a label duplicated in the import file', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const file = JSON.stringify([
      exportedBrand({id: 'brand-a', label: 'Acme Voice'}),
      exportedBrand({id: 'brand-b', label: 'Acme Voice'}),
    ])

    const {result} = await captureOutput<BrandImportSummary>(async () => BrandsImport.run(['--file', file, '--force']))

    expect(result?.created).to.equal(0)
    expect(result?.updated).to.equal(0)
    expect(result?.skipped).to.equal(2)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(0)
  })

  it('skips a brand whose label is duplicated in the existing hub data', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'}), hubBrand({id: 'brand-2', label: 'Acme Voice'})],
    })

    const {result} = await captureOutput<BrandImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand({label: 'Acme Voice'})]), '--force']),
    )

    expect(result?.created).to.equal(0)
    expect(result?.updated).to.equal(0)
    expect(result?.skipped).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(0)
  })
})
