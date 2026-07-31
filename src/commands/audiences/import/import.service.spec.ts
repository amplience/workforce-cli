import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {
  createImportContext,
  fetchExistingAudiences,
  ImportAudience,
  importAudience,
  parseAudiences,
} from './import.service.js'

function exportedAudience(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: 'Fashion-forward shoppers',
    gender: 'female',
    label: 'Young adults',
    ...overrides,
  }
}

function importAudienceFixture(overrides: Partial<ImportAudience> = {}): ImportAudience {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: 'Fashion-forward shoppers',
    gender: 'female',
    label: 'Young adults',
    ...overrides,
  }
}

function hubAudience(overrides: Partial<Audience> & {id: string; label: string}): Audience {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: null,
    gender: 'female',
    ...overrides,
  }
}

/** Mock a single audiences page (for fetchAllAudiences) or a mutation response. */
function mockGraphql(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => body,
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function audiencesPage(audiences: Audience[]): unknown {
  return {
    data: {
      node: {
        contentGenerationAudiences: {
          edges: audiences.map((node) => ({node})),
          pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
        },
      },
    },
  }
}

function makeContext(overrides: Partial<Parameters<typeof createImportContext>[0]> = {}) {
  return createImportContext({
    dryRun: false,
    duplicateExistingLabels: new Set<string>(),
    duplicateImportLabels: new Set<string>(),
    existingByLabel: new Map(),
    hubId: 'hub-123',
    token: 'token',
    ...overrides,
  })
}

describe('audiences import service', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  describe('parseAudiences', () => {
    it('parses a JSON array of audiences', () => {
      const contents = JSON.stringify([exportedAudience({label: 'One'}), exportedAudience({label: 'Two'})])

      const result = parseAudiences(contents)

      expect(result).to.have.length(2)
      expect(result[0]).to.deep.equal({
        ageRangeMax: 30,
        ageRangeMin: 18,
        description: 'Fashion-forward shoppers',
        gender: 'female',
        label: 'One',
      })
    })

    it('parses newline-delimited JSON', () => {
      const contents = [exportedAudience({label: 'One'}), exportedAudience({label: 'Two'})]
        .map((audience) => JSON.stringify(audience))
        .join('\n')

      const result = parseAudiences(contents)

      expect(result.map((audience) => audience.label)).to.deep.equal(['One', 'Two'])
    })

    it('throws when an audience is missing label or gender', () => {
      const contents = JSON.stringify([{ageRangeMax: 30, ageRangeMin: 18, label: 'L'}])

      expect(() => parseAudiences(contents)).to.throw('must contain "label" and "gender" string properties')
    })

    it('throws when an audience is missing the age range', () => {
      const contents = JSON.stringify([{gender: 'female', label: 'L'}])

      expect(() => parseAudiences(contents)).to.throw('must contain "ageRangeMin" and "ageRangeMax" whole numbers')
    })
  })

  describe('fetchExistingAudiences', () => {
    it('indexes uniquely-labelled audiences and collects duplicate labels', async () => {
      mockGraphql(
        audiencesPage([
          hubAudience({id: 'aud-1', label: 'Young adults'}),
          hubAudience({id: 'aud-2', label: 'Young adults'}),
          hubAudience({id: 'aud-3', label: 'Retirees'}),
        ]),
      )

      const {byLabel, duplicateLabels} = await fetchExistingAudiences('token', 'hub-123')

      expect([...byLabel.keys()]).to.deep.equal(['Retirees'])
      expect([...duplicateLabels]).to.deep.equal(['Young adults'])
    })
  })

  describe('importAudience', () => {
    it('creates a new audience when none exists with the label', async () => {
      mockGraphql({data: {createContentGenerationAudience: hubAudience({id: 'aud-new', label: 'Young adults'})}})

      const result = await importAudience(makeContext(), importAudienceFixture())

      expect(result).to.deep.equal({action: 'created', id: 'aud-new', label: 'Young adults'})

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
      expect(variables.input).to.include({cmsHubId: 'hub-123', gender: 'female', label: 'Young adults'})
    })

    it('updates an existing audience in place', async () => {
      const existing = new Map([['Young adults', hubAudience({id: 'aud-1', label: 'Young adults'})]])
      mockGraphql({data: {updateContentGenerationAudience: hubAudience({id: 'aud-1', label: 'Young adults'})}})

      const result = await importAudience(makeContext({existingByLabel: existing}), importAudienceFixture())

      expect(result).to.deep.equal({action: 'updated', id: 'aud-1', label: 'Young adults'})

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
      expect(variables.input).to.include({id: 'aud-1', label: 'Young adults'})
    })

    it('does not call the API on a dry-run create', async () => {
      mockGraphql({})

      const result = await importAudience(makeContext({dryRun: true}), importAudienceFixture())

      expect(result).to.deep.equal({action: 'created', label: 'Young adults'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('does not call the API on a dry-run update', async () => {
      const existing = new Map([['Young adults', hubAudience({id: 'aud-1', label: 'Young adults'})]])
      mockGraphql({})

      const result = await importAudience(
        makeContext({dryRun: true, existingByLabel: existing}),
        importAudienceFixture(),
      )

      expect(result).to.deep.equal({action: 'updated', id: 'aud-1', label: 'Young adults'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('records a failure when the create mutation errors', async () => {
      mockGraphql({errors: [{message: 'Boom'}]})

      const result = await importAudience(makeContext(), importAudienceFixture())

      expect(result.action).to.equal('failed')
      expect(result.error).to.contain('Boom')
    })

    it('skips an audience whose label is duplicated in the import file', async () => {
      mockGraphql({})

      const result = await importAudience(
        makeContext({duplicateImportLabels: new Set(['Young adults'])}),
        importAudienceFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Young adults', reason: 'duplicate-import'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('skips an audience whose label is duplicated in the existing data', async () => {
      mockGraphql({})

      const result = await importAudience(
        makeContext({duplicateExistingLabels: new Set(['Young adults'])}),
        importAudienceFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'Young adults', reason: 'duplicate-existing'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })
  })
})
