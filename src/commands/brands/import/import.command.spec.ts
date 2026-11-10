import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'
import type {DependencyImportSummary} from '../../../types/import.js'
import type {Tone} from '../../../types/tones.js'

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
const originalRun = BrandsImport.run.bind(BrandsImport)

async function runWithLogFile(argv: string[]): Promise<DependencyImportSummary> {
  const result = await originalRun([...argv, '--log-file', '/tmp/workforce-cli-brands-import.log'])
  return result
}

/** An opaque tone id, base64-encoded so it resolves to the `tone` entity kind. */
const TONE_REF_ID = Buffer.from('ContentGenerationTone:tone-src').toString('base64')

function enoent(): Error & {code: string} {
  const error = new Error('ENOENT') as Error & {code: string}
  error.code = 'ENOENT'
  return error
}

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
  let storedProfiles: string | undefined

  beforeEach(() => {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})
    vi.clearAllMocks()
    vi.spyOn(BrandsImport, 'run').mockImplementation(runWithLogFile as typeof BrandsImport.run)

    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

    vi.stubEnv('COLUMNS', '200')

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })

    // --dependencies-dir is now required for every run; default to an empty directory unless overridden.
    withDependencyFiles({})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  /** Serve the credentials file plus the named dependency files (by basename) from the dir. */
  const withDependencyFiles = (files: Record<string, string>): void => {
    readFileMock.mockImplementation(async (path) => {
      const p = String(path)
      if (p.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          throw enoent()
        }

        return storedProfiles
      }

      for (const [name, contents] of Object.entries(files)) {
        if (p.endsWith(name)) {
          return contents
        }
      }

      throw enoent()
    })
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

    const {error} = await captureOutput(async () =>
      BrandsImport.run(['--file', '[]', '--dependencies-dir', './deps', '--force']),
    )
    expect(error?.message).to.contain('No brands found')
  })

  it('errors when --dependencies-dir is omitted', async () => {
    withProfile()
    mockRoutedFetch({})

    const {error} = await captureOutput(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--force']),
    )
    expect(error?.message).to.contain('The --dependencies-dir flag is required')
  })

  it('creates a new brand and returns a summary', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.counts.created).to.equal(1)
    expect(result?.dependencies).to.deep.equal({})
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(1)
  })

  it('updates an existing brand in place', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'})]})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.updated).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(1)
  })

  it('does not mutate anything on a dry run', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run([
        '--file',
        JSON.stringify([exportedBrand()]),
        '--dependencies-dir',
        './deps',
        '--dry-run',
        '--force',
      ]),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('aborts when the user declines the confirmation', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})
    confirmMock.mockResolvedValue(false)
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})

    const {error, stderr} = await captureOutput(async () =>
      BrandsImport.run(['--file', JSON.stringify([exportedBrand()]), '--dependencies-dir', './deps']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('skips all brands sharing a label duplicated in the import file', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: []})

    const file = JSON.stringify([
      exportedBrand({id: 'brand-a', label: 'Acme Voice'}),
      exportedBrand({id: 'brand-b', label: 'Acme Voice'}),
    ])

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(0)
  })

  it('skips a brand whose label is duplicated in the existing hub data', async () => {
    withProfile()
    mockRoutedFetch({
      existingBrands: [hubBrand({id: 'brand-1', label: 'Acme Voice'}), hubBrand({id: 'brand-2', label: 'Acme Voice'})],
    })

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run([
        '--file',
        JSON.stringify([exportedBrand({label: 'Acme Voice'})]),
        '--dependencies-dir',
        './deps',
        '--force',
      ]),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBrandVoice')).to.have.length(0)
  })

  it('resolves a referenced tone by label against the target hub without --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: [{description: 'Warm', id: 'tone-1', label: 'Friendly'}]})
    withDependencyFiles({
      'tones.jsonl': JSON.stringify([{description: 'Warm', id: TONE_REF_ID, label: 'Friendly'}]),
    })

    const file = JSON.stringify([exportedBrand({tone: {id: TONE_REF_ID}})])

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    // The matching tone is only looked up, never created or updated.
    expect(fetchCallsMatching('createContentGenerationTone')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationTone')).to.have.length(0)
    const [, brandCreate] = fetchCallsMatching('createContentGenerationBrandVoice')[0] as [unknown, {body: string}]
    expect(brandCreate.body).to.contain('tone-1')
    expect(brandCreate.body).not.to.contain(TONE_REF_ID)
  })

  it('skips the brand when a referenced tone has no match on the target hub without --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})
    withDependencyFiles({
      'tones.jsonl': JSON.stringify([{description: 'Warm', id: TONE_REF_ID, label: 'Friendly'}]),
    })

    const file = JSON.stringify([exportedBrand({tone: {id: TONE_REF_ID}})])

    const {error, stdout} = await captureOutput(async () =>
      BrandsImport.run(['--file', file, '--dependencies-dir', './deps', '--force']),
    )

    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('imports a referenced tone from --dependencies-dir with --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})
    withDependencyFiles({
      'tones.jsonl': JSON.stringify([{description: 'Warm', id: TONE_REF_ID, label: 'Friendly'}]),
    })

    const file = JSON.stringify([exportedBrand({tone: {id: TONE_REF_ID}})])

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--dependencies-dir', './deps', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.dependencies.tone?.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationTone')).to.have.length(1)
    // The brand is created with the tone's target-hub id, not the source id.
    const [, brandCreate] = fetchCallsMatching('createContentGenerationBrandVoice')[0] as [unknown, {body: string}]
    expect(brandCreate.body).to.contain('tone-new')
    expect(brandCreate.body).not.to.contain(TONE_REF_ID)
  })

  it('skips the brand when a dependency is absent from the dependency files, even with --with-dependencies', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})
    withDependencyFiles({})

    const file = JSON.stringify([exportedBrand({tone: {id: TONE_REF_ID}})])

    const {error, stdout} = await captureOutput(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--dependencies-dir', './deps', '--force']),
    )

    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })

  it('skips the brand and reports the unresolved tone under --dry-run without failing', async () => {
    withProfile()
    mockRoutedFetch({existingBrands: [], existingTones: []})
    withDependencyFiles({})

    const file = JSON.stringify([exportedBrand({tone: {id: TONE_REF_ID}})])

    const {error, result, stderr} = await captureOutput<DependencyImportSummary>(async () =>
      BrandsImport.run(['--file', file, '--with-dependencies', '--dependencies-dir', './deps', '--dry-run']),
    )

    expect(error).to.equal(undefined)
    expect(result?.counts.skipped).to.equal(1)
    expect(result?.counts.created).to.equal(0)
    expect(stderr).to.contain('Skipped brand')
    expect(stderr).to.contain('has unresolved dependencies - tone')
    expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
  })
})
