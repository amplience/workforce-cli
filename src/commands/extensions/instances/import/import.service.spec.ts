import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {
  ExportedExtensionInstance,
  Extension,
  ExtensionInstance,
  ExtensionRelease,
  ExtensionReleasesPage,
} from '../../../../types/extensions.js'

import {createExtension, fetchExtensions, updateExtension} from '../../extensions.service.js'
import {
  createExtensionRelease,
  fetchExtensionReleases,
  updateExtensionRelease,
} from '../../releases/releases.service.js'
import {createExtensionInstance, updateExtensionInstance} from '../instances.service.js'
import {
  createImportContext,
  fetchExtensionsByLabel,
  findAmbiguousExtensionLabels,
  findDuplicateInstanceLabels,
  importInstance,
  parseInstances,
} from './import.service.js'

vi.mock('../../extensions.service.js', () => ({
  createExtension: vi.fn(),
  fetchExtensions: vi.fn(),
  updateExtension: vi.fn(),
}))
vi.mock('../../releases/releases.service.js', () => ({
  createExtensionRelease: vi.fn(),
  fetchExtensionReleases: vi.fn(),
  updateExtensionRelease: vi.fn(),
}))
vi.mock('../instances.service.js', () => ({
  createExtensionInstance: vi.fn(),
  updateExtensionInstance: vi.fn(),
}))

const createExtensionMock = vi.mocked(createExtension)
const fetchExtensionsMock = vi.mocked(fetchExtensions)
const updateExtensionMock = vi.mocked(updateExtension)
const createExtensionReleaseMock = vi.mocked(createExtensionRelease)
const fetchExtensionReleasesMock = vi.mocked(fetchExtensionReleases)
const updateExtensionReleaseMock = vi.mocked(updateExtensionRelease)
const createExtensionInstanceMock = vi.mocked(createExtensionInstance)
const updateExtensionInstanceMock = vi.mocked(updateExtensionInstance)

const HUB_ID = 'target-hub'
const TOKEN = 'token-123'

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
  overrides: Partial<Parameters<typeof createImportContext>[0]> = {},
): ReturnType<typeof createImportContext> {
  return createImportContext({
    ambiguousExtensionLabels: new Set<string>(),
    dryRun: false,
    duplicateExistingInstanceLabels: new Set<string>(),
    duplicateImportInstanceLabels: new Set<string>(),
    existingExtensionsByLabel: new Map(),
    existingInstancesByLabel: new Map(),
    hubId: HUB_ID,
    token: TOKEN,
    withDependencies: false,
    ...overrides,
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

  describe('findDuplicateInstanceLabels', () => {
    it('returns labels shared by more than one instance', () => {
      const result = findDuplicateInstanceLabels([
        makeInstance({label: 'A'}),
        makeInstance({label: 'A'}),
        makeInstance({label: 'B'}),
      ])

      expect([...result]).toEqual(['A'])
    })
  })

  describe('findAmbiguousExtensionLabels', () => {
    it('flags extension labels that map to more than one id', () => {
      const baseExtension = makeInstance().extension

      const result = findAmbiguousExtensionLabels([
        // Same extension used by two instances — fine.
        makeInstance({extension: {...baseExtension, id: 'ext-1', label: 'Shared'}}),
        makeInstance({extension: {...baseExtension, id: 'ext-1', label: 'Shared'}}),
        // Same label but different ids — ambiguous.
        makeInstance({extension: {...baseExtension, id: 'ext-2', label: 'Conflict'}}),
        makeInstance({extension: {...baseExtension, id: 'ext-3', label: 'Conflict'}}),
      ])

      expect([...result]).toEqual(['Conflict'])
    })
  })

  describe('importInstance', () => {
    it('skips when extension is not found in target hub (without --with-dependencies)', async () => {
      const result = await importInstance(makeContext(), makeInstance())

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('--with-dependencies')
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('skips an instance whose label is duplicated in the import file', async () => {
      const result = await importInstance(
        makeContext({duplicateImportInstanceLabels: new Set(['My Instance'])}),
        makeInstance(),
      )

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('import file')
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
      expect(updateExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('skips an instance whose label is duplicated in the existing hub data', async () => {
      const result = await importInstance(
        makeContext({duplicateExistingInstanceLabels: new Set(['My Instance'])}),
        makeInstance(),
      )

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('already exists on the hub')
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
      expect(updateExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('skips an instance whose extension label is referenced with conflicting ids', async () => {
      const result = await importInstance(
        makeContext({ambiguousExtensionLabels: new Set(['My Extension']), withDependencies: true}),
        makeInstance(),
      )

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('conflicting ids')
      // The dependencies must not be touched when the instance is skipped.
      expect(result.extension).toBeUndefined()
      expect(createExtensionMock).not.toHaveBeenCalled()
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('creates a new instance using target hub ids when extension and release are found by label', async () => {
      const existingExtensionsByLabel = new Map([
        ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext', label: 'My Extension'})],
      ])
      fetchExtensionReleasesMock.mockResolvedValue(releasePage([asRelease({id: 'target-rel', label: 'v1.0.0'})]))
      createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

      const result = await importInstance(makeContext({existingExtensionsByLabel}), makeInstance())

      expect(result.action).toBe('created')
      expect(result.id).toBe('new-inst')
      expect(createExtensionInstanceMock).toHaveBeenCalledWith(
        TOKEN,
        expect.objectContaining({extensionId: 'target-ext', extensionReleaseId: 'target-rel'}),
      )
    })

    it('skips when release label is not found on the matched extension in target hub', async () => {
      const existingExtensionsByLabel = new Map([
        ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext', label: 'My Extension'})],
      ])
      fetchExtensionReleasesMock.mockResolvedValue(releasePage([]))

      const result = await importInstance(makeContext({existingExtensionsByLabel}), makeInstance())

      expect(result.action).toBe('skipped')
      expect(result.reason).toContain('--with-dependencies')
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('updates an existing instance matched by label', async () => {
      updateExtensionInstanceMock.mockResolvedValue(asInstance({id: 'existing-inst'}))
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])

      const result = await importInstance(makeContext({existingInstancesByLabel}), makeInstance())

      expect(result.action).toBe('updated')
      expect(result.id).toBe('existing-inst')
      expect(updateExtensionInstanceMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({id: 'existing-inst'}))
      expect(createExtensionInstanceMock).not.toHaveBeenCalled()
    })

    it('captures a failed instance mutation without throwing', async () => {
      updateExtensionInstanceMock.mockRejectedValue(new Error('boom'))
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])

      const result = await importInstance(makeContext({existingInstancesByLabel}), makeInstance())

      expect(result.action).toBe('failed')
      expect(result.error).toBe('boom')
    })

    it('does not mutate in dry-run mode', async () => {
      const existingInstancesByLabel = new Map([
        ['My Instance', asInstance({id: 'existing-inst', label: 'My Instance'})],
      ])

      const result = await importInstance(makeContext({dryRun: true, existingInstancesByLabel}), makeInstance())

      expect(result.action).toBe('updated')
      expect(updateExtensionInstanceMock).not.toHaveBeenCalled()
    })

    describe('with dependencies', () => {
      it('creates a missing extension and release then uses their new ids', async () => {
        createExtensionMock.mockResolvedValue(asExtension({id: 'created-ext'}))
        createExtensionReleaseMock.mockResolvedValue(asRelease({id: 'created-rel'}))
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const result = await importInstance(makeContext({withDependencies: true}), makeInstance())

        expect(result.extension).toEqual({action: 'created', id: 'created-ext'})
        expect(result.release).toEqual({action: 'created', id: 'created-rel'})
        expect(createExtensionReleaseMock).toHaveBeenCalledWith(
          TOKEN,
          expect.objectContaining({extensionId: 'created-ext'}),
        )
        expect(createExtensionInstanceMock).toHaveBeenCalledWith(
          TOKEN,
          expect.objectContaining({extensionId: 'created-ext', extensionReleaseId: 'created-rel'}),
        )
      })

      it('matches an existing extension and release by label and uses the target ids', async () => {
        // The exported ids ("ext-1"/"rel-1") differ from the target hub's ids;
        // matching must be done by label so the instance references the target.
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'target-ext-99', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: true, id: 'target-rel-99', label: 'v1.0.0'})]),
        )
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const result = await importInstance(
          makeContext({existingExtensionsByLabel, withDependencies: true}),
          makeInstance(),
        )

        expect(result.extension).toEqual({action: 'updated', id: 'target-ext-99'})
        expect(result.release).toEqual({action: 'updated', id: 'target-rel-99'})
        expect(fetchExtensionReleasesMock).toHaveBeenCalledWith(TOKEN, 'target-ext-99', {after: undefined, first: 50})
        expect(updateExtensionMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({id: 'target-ext-99'}))
        expect(updateExtensionReleaseMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({id: 'target-rel-99'}))
        expect(createExtensionInstanceMock).toHaveBeenCalledWith(
          TOKEN,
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
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const result = await importInstance(
          makeContext({existingExtensionsByLabel, withDependencies: true}),
          makeInstance(),
        )

        expect(result.extension).toEqual({action: 'none', id: 'ext-1'})
        expect(updateExtensionMock).not.toHaveBeenCalled()
      })

      it('creates a release when the target extension has no release with that label', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'ext-1', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: true, id: 'other-rel', label: 'v0.9.0'})]),
        )
        createExtensionReleaseMock.mockResolvedValue(asRelease({id: 'created-rel'}))
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const result = await importInstance(
          makeContext({existingExtensionsByLabel, withDependencies: true}),
          makeInstance(),
        )

        expect(result.release).toEqual({action: 'created', id: 'created-rel'})
        expect(createExtensionReleaseMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({extensionId: 'ext-1'}))
      })

      it('updates a published release without sourceFiles', async () => {
        const existingExtensionsByLabel = new Map([
          ['My Extension', asExtension({cmsHub: {id: HUB_ID}, id: 'ext-1', label: 'My Extension'})],
        ])
        fetchExtensionReleasesMock.mockResolvedValue(
          releasePage([asRelease({draft: false, id: 'target-rel', label: 'v1.0.0'})]),
        )
        updateExtensionReleaseMock.mockResolvedValue(asRelease({draft: false, id: 'target-rel'}))
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const result = await importInstance(
          makeContext({existingExtensionsByLabel, withDependencies: true}),
          makeInstance(),
        )

        expect(result.release).toEqual({action: 'updated', id: 'target-rel'})
        expect(updateExtensionReleaseMock).toHaveBeenCalledWith(
          TOKEN,
          expect.not.objectContaining({sourceFiles: expect.anything()}),
        )
      })

      it('skips release creation when the export has no source files', async () => {
        createExtensionMock.mockResolvedValue(asExtension({id: 'created-ext'}))
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))

        const instance = makeInstance()
        delete instance.extensionRelease.sourceFiles

        const result = await importInstance(makeContext({withDependencies: true}), instance)

        expect(result.release?.action).toBe('skipped')
        expect(result.release?.reason).toContain('no source files')
        expect(createExtensionReleaseMock).not.toHaveBeenCalled()
      })

      it('skips extension and release management when READ permission is missing', async () => {
        createExtensionInstanceMock.mockResolvedValue(asInstance({id: 'new-inst'}))
        const instance = makeInstance()
        instance.extension.cmsHub.userPermissions = []

        const result = await importInstance(makeContext({withDependencies: true}), instance)

        expect(result.extension?.action).toBe('skipped')
        expect(result.release?.action).toBe('skipped')
        expect(fetchExtensionReleasesMock).not.toHaveBeenCalled()
        // The instance is still created using the exported ids.
        expect(result.action).toBe('created')
        expect(createExtensionInstanceMock).toHaveBeenCalledWith(
          TOKEN,
          expect.objectContaining({extensionId: 'ext-1', extensionReleaseId: 'rel-1'}),
        )
      })
    })
  })
})
