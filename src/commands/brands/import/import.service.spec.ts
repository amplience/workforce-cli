import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'
import type {Tone} from '../tones.service.js'

import {
  createImportContext,
  fetchExistingBrands,
  fetchExistingTones,
  findAmbiguousToneLabels,
  ImportBrand,
  importBrand,
  parseBrands,
} from './import.service.js'

function exportedBrand(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    brandName: 'Acme',
    brandRuleExclusions: ['cheap'],
    brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
    brandValues: [{description: 'We are bold', label: 'Bold'}],
    label: 'Acme Voice',
    locale: 'en_GB',
    tone: {description: 'Warm and welcoming', id: 'tone-1', label: 'Friendly'},
    ...overrides,
  }
}

function importBrandFixture(overrides: Partial<ImportBrand> = {}): ImportBrand {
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

/** Route fetch by the mutation/query it carries. */
function mockRoutedFetch(routes: {
  createBrand?: Brand
  createTone?: Tone
  updateBrand?: Brand
  updateTone?: Tone
}): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('createContentGenerationTone')) {
        data = {createContentGenerationTone: routes.createTone ?? {description: 'd', id: 'tone-new', label: 'Friendly'}}
      } else if (query.includes('updateContentGenerationTone')) {
        data = {updateContentGenerationTone: routes.updateTone ?? {description: 'd', id: 'tone-1', label: 'Friendly'}}
      } else if (query.includes('createContentGenerationBrandVoice')) {
        data = {
          createContentGenerationBrandVoice: routes.createBrand ?? hubBrand({id: 'brand-new', label: 'Acme Voice'}),
        }
      } else if (query.includes('updateContentGenerationBrandVoice')) {
        data = {updateContentGenerationBrandVoice: routes.updateBrand ?? hubBrand({id: 'brand-1', label: 'Acme Voice'})}
      } else {
        data = {}
      }

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

function brandInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const call = fetchMock.mock.calls.find(([, init]) =>
    (init as {body: string}).body.includes('ContentGenerationBrandVoice'),
  ) as [string, {body: string}]
  const {variables} = JSON.parse(call[1].body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

function toneCreated(): boolean {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.some(([, init]) => (init as {body: string}).body.includes('createContentGenerationTone'))
}

function toneUpdated(): boolean {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.some(([, init]) => (init as {body: string}).body.includes('updateContentGenerationTone'))
}

function makeContext(overrides: Partial<Parameters<typeof createImportContext>[0]> = {}) {
  return createImportContext({
    ambiguousImportToneLabels: new Set<string>(),
    dryRun: false,
    duplicateExistingLabels: new Set<string>(),
    duplicateExistingToneLabels: new Set<string>(),
    duplicateImportLabels: new Set<string>(),
    existingByLabel: new Map(),
    hubId: 'hub-123',
    token: 'token',
    tonesByLabel: new Map(),
    withDependencies: false,
    ...overrides,
  })
}

describe('brands import service', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  describe('parseBrands', () => {
    it('parses a JSON array of brands, capturing the tone by label and description', () => {
      const contents = JSON.stringify([exportedBrand({label: 'One'}), exportedBrand({label: 'Two'})])

      const result = parseBrands(contents)

      expect(result).to.have.length(2)
      expect(result[0]).to.deep.equal({
        brandName: 'Acme',
        brandRuleExclusions: ['cheap'],
        brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
        brandValues: [{description: 'We are bold', label: 'Bold'}],
        label: 'One',
        locale: 'en_GB',
        toneDescription: 'Warm and welcoming',
        toneId: 'tone-1',
        toneLabel: 'Friendly',
      })
    })

    it('parses newline-delimited JSON', () => {
      const contents = [exportedBrand({label: 'One'}), exportedBrand({label: 'Two'})]
        .map((brand) => JSON.stringify(brand))
        .join('\n')

      expect(parseBrands(contents).map((brand) => brand.label)).to.deep.equal(['One', 'Two'])
    })

    it('throws when a brand is missing label or locale', () => {
      const contents = JSON.stringify([{brandName: 'x', label: 'L'}])

      expect(() => parseBrands(contents)).to.throw('must contain "label" and "locale" string properties')
    })
  })

  describe('fetchExistingBrands', () => {
    it('indexes uniquely-labelled brands and collects duplicate labels', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({
            data: {
              node: {
                contentGenerationBrandVoices: {
                  edges: [
                    {node: hubBrand({id: 'brand-1', label: 'Acme Voice'})},
                    {node: hubBrand({id: 'brand-2', label: 'Acme Voice'})},
                    {node: hubBrand({id: 'brand-3', label: 'Other Voice'})},
                  ],
                },
              },
            },
          }),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )

      const {byLabel, duplicateLabels} = await fetchExistingBrands('token', 'hub-123')

      expect([...byLabel.keys()]).to.deep.equal(['Other Voice'])
      expect([...duplicateLabels]).to.deep.equal(['Acme Voice'])
    })
  })

  describe('findAmbiguousToneLabels', () => {
    it('ignores a tone label repeated with the same id', () => {
      const brands = [
        importBrandFixture({label: 'A', toneId: 'tone-1', toneLabel: 'Friendly'}),
        importBrandFixture({label: 'B', toneId: 'tone-1', toneLabel: 'Friendly'}),
      ]

      expect([...findAmbiguousToneLabels(brands)]).to.deep.equal([])
    })

    it('flags a tone label shared by more than one id', () => {
      const brands = [
        importBrandFixture({label: 'A', toneId: 'tone-1', toneLabel: 'Friendly'}),
        importBrandFixture({label: 'B', toneId: 'tone-2', toneLabel: 'Friendly'}),
      ]

      expect([...findAmbiguousToneLabels(brands)]).to.deep.equal(['Friendly'])
    })

    it('ignores brands without a tone', () => {
      const brands = [importBrandFixture({label: 'A'}), importBrandFixture({label: 'B'})]

      expect([...findAmbiguousToneLabels(brands)]).to.deep.equal([])
    })
  })

  describe('fetchExistingTones', () => {
    it('indexes uniquely-labelled tones and collects duplicate labels', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({
            data: {
              node: {
                contentGenerationTones: {
                  edges: [
                    {node: {description: 'd', id: 'tone-1', label: 'Friendly'}},
                    {node: {description: 'e', id: 'tone-2', label: 'Friendly'}},
                    {node: {description: 'f', id: 'tone-3', label: 'Formal'}},
                  ],
                },
              },
            },
          }),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )

      const {byLabel, duplicateLabels} = await fetchExistingTones('token', 'hub-123')

      expect([...byLabel.keys()]).to.deep.equal(['Formal'])
      expect([...duplicateLabels]).to.deep.equal(['Friendly'])
    })
  })

  describe('importBrand', () => {
    it('creates a new brand when none exists with the label', async () => {
      mockRoutedFetch({})

      const result = await importBrand(makeContext(), importBrandFixture())

      expect(result).to.deep.equal({action: 'created', id: 'brand-new', label: 'Acme Voice'})
      expect(brandInput()).to.include({cmsHubId: 'hub-123', label: 'Acme Voice', locale: 'en_GB'})
    })

    it('updates an existing brand in place', async () => {
      mockRoutedFetch({})
      const existing = new Map([['Acme Voice', hubBrand({id: 'brand-1', label: 'Acme Voice'})]])

      const result = await importBrand(makeContext({existingByLabel: existing}), importBrandFixture())

      expect(result).to.deep.equal({action: 'updated', id: 'brand-1', label: 'Acme Voice'})
      expect(brandInput()).to.include({id: 'brand-1'})
    })

    it('links to an existing tone by label without creating one', async () => {
      mockRoutedFetch({})
      const tones = new Map<string, Tone>([['Friendly', {description: 'd', id: 'tone-1', label: 'Friendly'}]])

      await importBrand(makeContext({tonesByLabel: tones}), importBrandFixture({toneLabel: 'Friendly'}))

      expect(toneCreated()).to.equal(false)
      expect(brandInput()).to.include({tone: 'tone-1'})
    })

    it('creates a missing tone when --with-dependencies is set and uses its id', async () => {
      mockRoutedFetch({createTone: {description: 'Warm', id: 'tone-new', label: 'Friendly'}})

      const context = makeContext({withDependencies: true})
      await importBrand(context, importBrandFixture({toneDescription: 'Warm', toneLabel: 'Friendly'}))

      expect(toneCreated()).to.equal(true)
      expect(brandInput()).to.include({tone: 'tone-new'})
      expect([...context.createdToneLabels]).to.deep.equal(['Friendly'])
    })

    it('updates an existing tone when --with-dependencies is set', async () => {
      mockRoutedFetch({updateTone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}})
      const tones = new Map<string, Tone>([['Friendly', {description: 'Cold', id: 'tone-1', label: 'Friendly'}]])

      const context = makeContext({tonesByLabel: tones, withDependencies: true})
      await importBrand(context, importBrandFixture({toneDescription: 'Warm', toneLabel: 'Friendly'}))

      expect(toneUpdated()).to.equal(true)
      expect(brandInput()).to.include({tone: 'tone-1'})
      expect([...context.updatedToneLabels]).to.deep.equal(['Friendly'])
    })

    it('updates a tone shared by several brands only once', async () => {
      mockRoutedFetch({updateTone: {description: 'Warm', id: 'tone-1', label: 'Friendly'}})
      const tones = new Map<string, Tone>([['Friendly', {description: 'Cold', id: 'tone-1', label: 'Friendly'}]])

      const context = makeContext({tonesByLabel: tones, withDependencies: true})
      await importBrand(context, importBrandFixture({label: 'One', toneDescription: 'Warm', toneLabel: 'Friendly'}))
      await importBrand(context, importBrandFixture({label: 'Two', toneDescription: 'Warm', toneLabel: 'Friendly'}))

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const toneUpdateCalls = fetchMock.mock.calls.filter(([, init]) =>
        (init as {body: string}).body.includes('updateContentGenerationTone'),
      )
      expect(toneUpdateCalls).to.have.length(1)
      expect([...context.updatedToneLabels]).to.deep.equal(['Friendly'])
    })

    it('does not update an existing tone when the import carries no tone description', async () => {
      mockRoutedFetch({})
      const tones = new Map<string, Tone>([['Friendly', {description: 'Warm', id: 'tone-1', label: 'Friendly'}]])

      const context = makeContext({tonesByLabel: tones, withDependencies: true})
      await importBrand(context, importBrandFixture({toneLabel: 'Friendly'}))

      expect(toneUpdated()).to.equal(false)
      expect([...context.updatedToneLabels]).to.deep.equal([])
    })

    it('does not update an existing tone without --with-dependencies', async () => {
      mockRoutedFetch({})
      const tones = new Map<string, Tone>([['Friendly', {description: 'Cold', id: 'tone-1', label: 'Friendly'}]])

      await importBrand(
        makeContext({tonesByLabel: tones}),
        importBrandFixture({toneDescription: 'Warm', toneLabel: 'Friendly'}),
      )

      expect(toneUpdated()).to.equal(false)
    })

    it('notes a tone update on a dry run without calling the API', async () => {
      mockRoutedFetch({})
      const tones = new Map<string, Tone>([['Friendly', {description: 'Cold', id: 'tone-1', label: 'Friendly'}]])

      const context = makeContext({dryRun: true, tonesByLabel: tones, withDependencies: true})
      await importBrand(context, importBrandFixture({toneDescription: 'Warm', toneLabel: 'Friendly'}))

      expect(toneUpdated()).to.equal(false)
      expect([...context.updatedToneLabels]).to.deep.equal(['Friendly'])
    })

    it('omits the tone when it is missing and --with-dependencies is not set', async () => {
      mockRoutedFetch({})

      await importBrand(makeContext(), importBrandFixture({toneLabel: 'Friendly'}))

      expect(toneCreated()).to.equal(false)
      expect(brandInput()).to.not.have.property('tone')
    })

    it('skips a brand whose tone label is ambiguous in the import data when --with-dependencies is set', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({ambiguousImportToneLabels: new Set(['Friendly']), withDependencies: true}),
        importBrandFixture({toneLabel: 'Friendly'}),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Acme Voice', reason: 'tone-duplicate-import'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('skips a brand whose tone label is duplicated in the existing hub tones when --with-dependencies is set', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({duplicateExistingToneLabels: new Set(['Friendly']), withDependencies: true}),
        importBrandFixture({toneLabel: 'Friendly'}),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Acme Voice', reason: 'tone-duplicate-existing'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('imports a brand referencing an ambiguous tone when --with-dependencies is not set', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({
          ambiguousImportToneLabels: new Set(['Friendly']),
          duplicateExistingToneLabels: new Set(['Friendly']),
        }),
        importBrandFixture({toneLabel: 'Friendly'}),
      )

      expect(result).to.deep.equal({action: 'created', id: 'brand-new', label: 'Acme Voice'})
      expect(brandInput()).to.not.have.property('tone')
    })

    it('does not skip a brand without a tone when a tone label is ambiguous', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({ambiguousImportToneLabels: new Set(['Friendly']), withDependencies: true}),
        importBrandFixture(),
      )

      expect(result).to.deep.equal({action: 'created', id: 'brand-new', label: 'Acme Voice'})
    })

    it('does not call the API on a dry-run create', async () => {
      mockRoutedFetch({})

      const result = await importBrand(makeContext({dryRun: true}), importBrandFixture())

      expect(result).to.deep.equal({action: 'created', label: 'Acme Voice'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('records a failure when the create mutation errors', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({errors: [{message: 'Boom'}]}),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )

      const result = await importBrand(makeContext(), importBrandFixture())

      expect(result.action).to.equal('failed')
      expect(result.error).to.contain('Boom')
    })

    it('skips a brand whose label is duplicated in the import file', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({duplicateImportLabels: new Set(['Acme Voice'])}),
        importBrandFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Acme Voice', reason: 'duplicate-import'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('skips a brand whose label is duplicated in the existing data', async () => {
      mockRoutedFetch({})

      const result = await importBrand(
        makeContext({duplicateExistingLabels: new Set(['Acme Voice'])}),
        importBrandFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Acme Voice', reason: 'duplicate-existing'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })
  })
})
