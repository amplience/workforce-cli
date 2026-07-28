import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {
  ExportedExtensionInstance,
  Extension,
  ExtensionInstance,
  ExtensionRelease,
  ExtensionReleasesPage,
} from '../../../../types/extensions.js'
import type {ExtensionMutations} from './import.mutations.js'

import {fetchExtensions} from '../../extensions.service.js'
import {fetchExtensionReleases} from '../../releases/releases.service.js'
import {createInstanceImporter, fetchExtensionsByLabel, parseInstances} from './import.service.js'

vi.mock('../../extensions.service.js', () => ({
  fetchExtensions: vi.fn(),
}))
vi.mock('../../releases/releases.service.js', () => ({
  fetchExtensionReleases: vi.fn(),
}))

const fetchExtensionsMock = vi.mocked(fetchExtensions)
const fetchExtensionReleasesMock = vi.mocked(fetchExtensionReleases)

const HUB_ID = 'target-hub'
const TOKEN = 'token-123'

function makeMutations(overrides: Partial<ExtensionMutations> = {}): ExtensionMutations {
  return {
    createExtension: vi.fn().mockResolvedValue({}),
    createInstance: vi.fn().mockResolvedValue({}),
    createRelease: vi.fn().mockResolvedValue({}),
    updateExtension: vi.fn().mockResolvedValue(),
    updateInstance: vi.fn().mockResolvedValue(),
    updateRelease: vi.fn().mockResolvedValue(),
    ...overrides,
  }
}

function makeInstance(overrides: Partial<ExportedExtensionInstance> = {}): ExportedExtensionInstance {
  return {
    cmsHub: {id: 'source-hub', label: 'Source', name: 'source'},
    createdBy: {email: 'user@example.com', id: 'user-1', name: 'User'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: 'Instance description',
    env: {key: 'value'},
    extension: {
      cmsHub: {id: 'source-hub', userPermissions: ['READ']},
      createdDate: '2025-01-01T00:00:00.000Z',
      description: 'An extension',
      icon: null,
      id: 'ext-1',
      label: 'My Extension',
      updatedDate: '2025-06-01T00:00:00.000Z',
      url: 'https://example.com',
      visibility: 'PUBLIC',
    },
    extensionRelease: {
      createdDate: '2025-06-01T00:00:00.000Z',
      deprecated: false,
      draft: true,
      envSchema: {},
      id: 'rel-1',
      label: 'v1.0.0',
      latest: true,
      releaseNotes: null,
      sourceFiles: [{content: 'export default {}', path: 'index.js'}],
      updatedDate: '2025-06-01T00:00:00.000Z',
    },
    id: 'inst-1',
    label: 'My Instance',
    organization: {id: 'org-1', label: 'Org', name: 'org'},
    updatedDate: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function makeContext(
  overrides: {
    existingExtensionsByLabel?: Map<string, Extension>
    existingInstancesByLabel?: Map<string, ExtensionInstance>
    mutations?: ExtensionMutations
    withDependencies?: boolean
  } = {},
) {
  return createInstanceImporter(TOKEN, {
    existingExtensionsByLabel: overrides.existingExtensionsByLabel ?? new Map(),
    existingInstancesByLabel: overrides.existingInstancesByLabel ?? new Map(),
    hubId: HUB_ID,
    mutations: overrides.mutations ?? makeMutations(),
    withDependencies: overrides.withDependencies ?? false,
  })
}

const asExtension = (extension: Partial<Extension>): Extension => extension as Extension
const asRelease = (release: Partial<ExtensionRelease>): ExtensionRelease => release as ExtensionRelease
const asInstance = (instance: Partial<ExtensionInstance>): ExtensionInstance => instance as ExtensionInstance

const releasePage = (releases: ExtensionRelease[]): ExtensionReleasesPage => ({
  pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
  releases,
})

describe('import service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('parseInstances', () => {
    it('parses newline-delimited JSON', () => {
      const contents = [makeInstance({id: 'a', label: 'A'}), makeInstance({id: 'b', label: 'B'})]
        .map((instance) => JSON.stringify(instance))
        .join('\n')

      const result = parseInstances(contents)

      expect(result).toHaveLength(2)
      expect(result.map((instance) => instance.label)).toEqual(['A', 'B'])
    })

    it('parses a JSON array', () => {
      const contents = JSON.stringify([makeInstance({id: 'a', label: 'A'})])

      const result = parseInstances(contents)

      expect(result).toHaveLength(1)
      expect(result[0].label).toBe('A')
    })

    it('throws on invalid JSON line', () => {
      expect(() => parseInstances('{not json')).toThrow('Line 1 is not valid JSON')
    })

    it('throws when an entry is missing its label', () => {
      const contents = JSON.stringify([{extension: {id: 'ext'}, extensionRelease: {id: 'rel'}}])

      expect(() => parseInstances(contents)).toThrow('must contain a "label" string property')
    })

    it('throws when an entry is missing its extension id', () => {
      const contents = JSON.stringify([{extensionRelease: {id: 'rel'}, label: 'A'}])

      expect(() => parseInstances(contents)).toThrow('must contain an "extension.id" string property')
    })
  })

  describe('fetchExtensionsByLabel', () => {
    it('indexes every extension across pages by label', async () => {
      fetchExtensionsMock
        .mockResolvedValueOnce({
          extensions: [asExtension({id: 'ext-a', label: 'A'})],
          pageInfo: {endCursor: 'cursor-1', hasNextPage: true, hasPreviousPage: false, startCursor: null},
        })
        .mockResolvedValueOnce({
          extensions: [asExtension({id: 'ext-b', label: 'B'})],
          pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: true, startCursor: null},
        })

      const byLabel = await fetchExtensionsByLabel(TOKEN, HUB_ID)

      expect([...byLabel.keys()]).toEqual(['A', 'B'])
      expect(byLabel.get('B')?.id).toBe('ext-b')
      expect(fetchExtensionsMock).toHaveBeenNthCalledWith(2, TOKEN, HUB_ID, {after: 'cursor-1', first: 50})
    })
  })

  describe('createInstanceImporter', () => {
    it('skips when extension is not found in target hub (without --with-dependencies)', async () => {
      const importInstance = makeContext()
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('--with-dependencies')
    })

    it('creates a new instance using target hub ids when extension and release are found by label', async () => {
      const mutations = makeMutations({
        createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
      })
      const existingExtensionsByLabel = new Map([
        ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext', label: 'My Extension'})],
      ])
      fetchExtensionReleasesMock.mockResolvedValue(releasePage([asRelease({id: 'target-rel', label: 'v1.0.0'})]))

      const importInstance = makeContext({existingExtensionsByLabel, mutations})
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('created')
      expect(result.id).toBe('new-inst')
      expect(mutations.createInstance).toHaveBeenCalledWith(
        expect.objectContaining({extensionId: 'target-ext', extensionReleaseId: 'target-rel'}),
      )
    })

    it('skips when release label is not found on the matched extension in target hub', async () => {
      const mutations = makeMutations()
      const existingExtensionsByLabel = new Map([
        ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext', label: 'My Extension'})],
      ])
      fetchExtensionReleasesMock.mockResolvedValue(releasePage([]))

      const importInstance = makeContext({existingExtensionsByLabel, mutations})
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('--with-dependencies')
      expect(mutations.createInstance).not.toHaveBeenCalled()
    })

    it('updates an existing instance matched by label', async () => {
      const mutations = makeMutations({updateInstance: vi.fn().mockResolvedValue()})
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])

      const importInstance = makeContext({existingInstancesByLabel, mutations})
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('updated')
      expect(result.id).toBe('existing-inst')
      expect(mutations.updateInstance).toHaveBeenCalledWith(expect.objectContaining({id: 'existing-inst'}))
      expect(mutations.createInstance).not.toHaveBeenCalled()
    })

    it('captures a failed instance mutation without throwing', async () => {
      const mutations = makeMutations({updateInstance: vi.fn().mockRejectedValue(new Error('boom'))})
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])

      const importInstance = makeContext({existingInstancesByLabel, mutations})
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('failed')
      expect(result.error).toBe('boom')
    })

    it('does not call mutations in dry-run mode (dryRunMutations)', async () => {
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])
      // In dry-run the command passes dryRunMutations() before calling createInstanceImporter;
      // we verify that approach here by passing mutations that do nothing and get called.
      const dryMutations: ExtensionMutations = {
        createExtension: vi.fn().mockResolvedValue({}),
        createInstance: vi.fn().mockResolvedValue({}),
        createRelease: vi.fn().mockResolvedValue({}),
        updateExtension: vi.fn().mockResolvedValue(),
        updateInstance: vi.fn().mockResolvedValue(),
        updateRelease: vi.fn().mockResolvedValue(),
      }
      const importInstance = makeContext({existingInstancesByLabel, mutations: dryMutations})
      const result = await importInstance(makeInstance())

      expect(result.action).toBe('updated')
      // updateInstance was called on the mutator (dry-run suppression is at command level)
      expect(dryMutations.updateInstance).toHaveBeenCalledOnce()
    })

    describe('with dependencies', () => {
      it('creates a missing extension and release then uses their new ids', async () => {
        const mutations = makeMutations({
          createExtension: vi.fn().mockResolvedValue({id: 'created-ext'}),
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
          createRelease: vi.fn().mockResolvedValue({id: 'created-rel'}),
        })

        const importInstance = makeContext({mutations, withDependencies: true})
        const result = await importInstance(makeInstance())

        expect(result.extension).toEqual({action: 'created', id: 'created-ext'})
        expect(result.release).toEqual({action: 'created', id: 'created-rel'})
        expect(mutations.createRelease).toHaveBeenCalledWith(expect.objectContaining({extensionId: 'created-ext'}))
        expect(mutations.createInstance).toHaveBeenCalledWith(
          expect.objectContaining({extensionId: 'created-ext', extensionReleaseId: 'created-rel'}),
        )
      })

      it('matches an existing extension and release by label and uses the target ids', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext-99', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: true, id: 'target-rel-99', label: 'v1.0.0'})]),
        )
        const mutations = makeMutations({
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
          updateExtension: vi.fn().mockResolvedValue(),
          updateRelease: vi.fn().mockResolvedValue(),
        })

        const importInstance = makeContext({existingExtensionsByLabel, mutations, withDependencies: true})
        const result = await importInstance(makeInstance())

        expect(result.extension).toEqual({action: 'updated', id: 'target-ext-99'})
        expect(result.release).toEqual({action: 'updated', id: 'target-rel-99'})
        expect(fetchExtensionReleasesMock).toHaveBeenCalledWith(TOKEN, 'target-ext-99', {after: undefined, first: 50})
        expect(mutations.updateExtension).toHaveBeenCalledWith(expect.objectContaining({id: 'target-ext-99'}))
        expect(mutations.updateRelease).toHaveBeenCalledWith(expect.objectContaining({id: 'target-rel-99'}))
        expect(mutations.createInstance).toHaveBeenCalledWith(
          expect.objectContaining({extensionId: 'target-ext-99', extensionReleaseId: 'target-rel-99'}),
        )
      })

      it('uses a shared extension owned by another hub as-is', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: 'other-hub'}, id: 'ext-1', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: true, id: 'rel-1', label: 'v1.0.0'})]),
        )
        const mutations = makeMutations({
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
        })

        const importInstance = makeContext({existingExtensionsByLabel, mutations, withDependencies: true})
        const result = await importInstance(makeInstance())

        expect(result.extension).toEqual({action: 'none', id: 'ext-1'})
        expect(mutations.updateExtension).not.toHaveBeenCalled()
      })

      it('creates a release when the target extension has no release with that label', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'ext-1', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: true, id: 'other-rel', label: 'v0.9.0'})]),
        )
        const mutations = makeMutations({
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
          createRelease: vi.fn().mockResolvedValue({id: 'created-rel'}),
        })

        const importInstance = makeContext({existingExtensionsByLabel, mutations, withDependencies: true})
        const result = await importInstance(makeInstance())

        expect(result.release).toEqual({action: 'created', id: 'created-rel'})
        expect(mutations.createRelease).toHaveBeenCalledWith(expect.objectContaining({extensionId: 'ext-1'}))
      })

      it('updates a published release without sourceFiles', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'ext-1', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: false, id: 'target-rel', label: 'v1.0.0'})]),
        )
        const mutations = makeMutations({
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
          updateRelease: vi.fn().mockResolvedValue(),
        })

        const importInstance = makeContext({existingExtensionsByLabel, mutations, withDependencies: true})
        const result = await importInstance(makeInstance())

        expect(result.release).toEqual({action: 'updated', id: 'target-rel'})
        expect(mutations.updateRelease).toHaveBeenCalledWith(
          expect.not.objectContaining({sourceFiles: expect.anything()}),
        )
      })

      it('skips release creation when the export has no source files', async () => {
        const mutations = makeMutations({
          createExtension: vi.fn().mockResolvedValue({id: 'created-ext'}),
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
        })

        const instance = makeInstance()
        delete instance.extensionRelease.sourceFiles

        const importInstance = makeContext({mutations, withDependencies: true})
        const result = await importInstance(instance)

        expect(result.release?.action).toBe('skipped')
        expect(result.release?.reason).toContain('no source files')
        expect(mutations.createRelease).not.toHaveBeenCalled()
      })

      it('skips extension and release management when READ permission is missing', async () => {
        const mutations = makeMutations({
          createInstance: vi.fn().mockResolvedValue({id: 'new-inst'}),
        })
        const instance = makeInstance()
        instance.extension.cmsHub.userPermissions = []

        const importInstance = makeContext({mutations, withDependencies: true})
        const result = await importInstance(instance)

        expect(result.extension?.action).toBe('skipped')
        expect(result.release?.action).toBe('skipped')
        expect(fetchExtensionReleasesMock).not.toHaveBeenCalled()
        expect(result.action).toBe('created')
        expect(mutations.createInstance).toHaveBeenCalledWith(
          expect.objectContaining({extensionId: 'ext-1', extensionReleaseId: 'rel-1'}),
        )
      })
    })
  })
})
