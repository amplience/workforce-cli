import {describe, expect, it, vi} from 'vitest'

import type {AIModel} from '../../../types/ai-models.js'
import type {CustomTemplate} from '../../../types/custom-templates.js'
import type {Extension, ExtensionRelease} from '../../../types/extensions.js'
import type {ImporterTransport, ImportOutcome} from '../importer.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, importItem} from '../engine.js'
import {createAiModelImporter} from './ai-model.js'
import {createBrandImporter} from './brand.js'
import {createCustomTemplateImporter} from './custom-template.js'
import {createExtensionInstanceImporter} from './extension-instance.js'
import {createExtensionReleaseImporter} from './extension-release.js'
import {createExtensionImporter} from './extension.js'

function ctx<E>(index: ReturnType<typeof buildExistingIndex<E>>) {
  return {
    cache: new Map<string, ImportOutcome>(),
    dryRun: false,
    idMap: new Map<string, string>(),
    importAmbiguous: new Set<string>(),
    index,
  }
}

function noopTransport<E extends {id: string}, C, U>(): ImporterTransport<E, C, U> {
  return {create: vi.fn(), list: vi.fn(async () => []), update: vi.fn()}
}

const aiModel = (id: string, enabled: boolean): AIModel => ({enabled, id}) as AIModel
const extensionEntity = (id: string, label: string, hubId: string): Extension =>
  ({cmsHub: {id: hubId}, id, label}) as Extension

describe('entity importers', () => {
  describe('ai-model', () => {
    it('updates when the enabled state differs', async () => {
      const update = vi.fn(async () => aiModel('m1', true))
      const def = createAiModelImporter({...noopTransport(), update}, 'hub-1', () => [])
      const index = buildExistingIndex([aiModel('m1', false)], (m) => m.id)

      const outcome = await importItem(def, {enabled: true, id: 'm1'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('updated')
      expect(update).toHaveBeenCalledWith({enabled: true, hubId: 'hub-1', id: 'm1'})
    })

    it('reuses when the enabled state already matches', async () => {
      const update = vi.fn()
      const def = createAiModelImporter({...noopTransport(), update}, 'hub-1', () => [])
      const index = buildExistingIndex([aiModel('m1', true)], (m) => m.id)

      const outcome = await importItem(def, {enabled: true, id: 'm1'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('already enabled')
      expect(update).not.toHaveBeenCalled()
    })

    it('skips a model that is not on the hub', async () => {
      const def = createAiModelImporter(noopTransport(), 'hub-1', () => [])
      const index = buildExistingIndex<AIModel>([], (m) => m.id)

      const outcome = await importItem(def, {enabled: true, id: 'missing'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('not available')
    })
  })

  describe('extension', () => {
    it('reuses an extension owned by another hub', async () => {
      const update = vi.fn()
      const def = createExtensionImporter({...noopTransport(), update}, 'hub-1', () => [])
      const index = buildExistingIndex([extensionEntity('e1', 'Ext', 'other-hub')], (e) => e.label)

      const outcome = await importItem(def, {label: 'Ext'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('another hub')
      expect(outcome.targetId).toEqual('e1')
      expect(update).not.toHaveBeenCalled()
    })

    it('updates an extension owned by this hub', async () => {
      const update = vi.fn(async () => extensionEntity('e1', 'Ext', 'hub-1'))
      const def = createExtensionImporter({...noopTransport(), update}, 'hub-1', () => [])
      const index = buildExistingIndex([extensionEntity('e1', 'Ext', 'hub-1')], (e) => e.label)

      const outcome = await importItem(def, {label: 'Ext'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('updated')
      expect(update).toHaveBeenCalledOnce()
    })

    it('skips an externally-managed (global) extension as external but keeps its id', async () => {
      const create = vi.fn()
      const update = vi.fn()
      const def = createExtensionImporter(
        {...noopTransport(), create, update},
        'hub-1',
        () => [],
        new Set(['e-global']),
      )
      const index = buildExistingIndex<Extension>([], (e) => e.label)
      const context = ctx(index)

      const outcome = await importItem(def, {id: 'e-global', label: 'Ext'}, context, emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('externally')
      expect(outcome.targetId).toEqual('e-global')
      // The id is still mapped to itself so flow references resolve without a warning.
      expect(context.idMap.get('e-global')).toEqual('e-global')
      expect(create).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('extension-release', () => {
    it('matches an existing release by (extension id, label) via the per-extension loader', async () => {
      const release = {extension: {id: 'ext-target'}, id: 'rel-target', label: 'R1'} as ExtensionRelease
      const listReleases = vi.fn(async () => [release])
      const def = createExtensionReleaseImporter(noopTransport(), listReleases, () => [])

      const index = await def.loadExisting!(
        [{extension: {id: 'ext-target'}, id: 'rel-src', label: 'R1'}],
        def.transport,
      )

      expect(listReleases).toHaveBeenCalledWith('ext-target')
      expect(index.get('ext-target:R1')?.id).toEqual('rel-target')
    })

    it('does not load releases for an externally-managed (global) extension', async () => {
      const listReleases = vi.fn(async () => [])
      const def = createExtensionReleaseImporter(noopTransport(), listReleases, () => [], new Set(['ext-global']))

      await def.loadExisting!([{extension: {id: 'ext-global'}, id: 'rel-src', label: 'R1'}], def.transport)

      expect(listReleases).not.toHaveBeenCalled()
    })

    it('skips a release of an externally-managed (global) extension but keeps its id', async () => {
      const create = vi.fn()
      const update = vi.fn()
      const listReleases = vi.fn(async () => [])
      const def = createExtensionReleaseImporter(
        {...noopTransport(), create, update},
        listReleases,
        () => [],
        new Set(['ext-global']),
      )
      const index = buildExistingIndex<ExtensionRelease>([], (r) => r.id)

      const outcome = await importItem(
        def,
        {extension: {id: 'ext-global'}, id: 'rel-global', label: 'R1'},
        ctx(index),
        emptyCounts(),
      )

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('externally')
      expect(outcome.targetId).toEqual('rel-global')
      expect(create).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
    })

    it('only sets latest when true, never sending latest:false (the API cannot unset latest)', () => {
      const def = createExtensionReleaseImporter(
        noopTransport(),
        async () => [],
        () => [],
      )
      const existing = {extension: {id: 'ext-1'}, id: 'rel-target', label: 'R1'} as ExtensionRelease
      const base = {extension: {id: 'ext-1'}, id: 'rel-src', label: 'R1'}

      expect(def.buildUpdate({...base, latest: false}, existing)).not.toHaveProperty('latest')
      expect(def.buildUpdate({...base, latest: true}, existing)).toMatchObject({latest: true})
      expect(def.buildCreate({...base, latest: false})).not.toHaveProperty('latest')
      expect(def.buildCreate({...base, latest: true})).toMatchObject({latest: true})
    })

    it('omits sourceFiles from the update when the existing release is latest (the API rejects updating them)', () => {
      const def = createExtensionReleaseImporter(
        noopTransport(),
        async () => [],
        () => [],
      )
      const sourceFiles = [{content: 'export default {}', path: 'index.js'}]
      const base = {extension: {id: 'ext-1'}, id: 'rel-src', label: 'R1', sourceFiles}
      const latestExisting = {extension: {id: 'ext-1'}, id: 'rel-target', label: 'R1', latest: true} as ExtensionRelease
      const notLatestExisting = {
        extension: {id: 'ext-1'},
        id: 'rel-target',
        label: 'R1',
        latest: false,
      } as ExtensionRelease

      // The gate is on the target release being overwritten, not the import data.
      expect(def.buildUpdate({...base, latest: false}, latestExisting)).not.toHaveProperty('sourceFiles')
      // Promoting a non-latest release to latest still updates its source files.
      expect(def.buildUpdate({...base, latest: true}, notLatestExisting)).toMatchObject({latest: true, sourceFiles})
    })
  })

  describe('custom-template', () => {
    it('skips a public (global) template as external but keeps its id', async () => {
      const create = vi.fn()
      const update = vi.fn()
      const def = createCustomTemplateImporter({...noopTransport(), create, update}, 'hub-1', () => [])
      const index = buildExistingIndex<CustomTemplate>([], (t) => t.label)

      const outcome = await importItem(def, {cmsHub: null, id: 't-global', label: 'T'}, ctx(index), emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('externally')
      expect(outcome.targetId).toEqual('t-global')
      expect(create).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
    })
  })

  describe('brand', () => {
    it('maps the (remapped) tone id into the create payload', () => {
      const def = createBrandImporter(noopTransport(), 'hub-1', () => [])
      const input = def.buildCreate({label: 'B', locale: 'en_US', tone: {id: 'tone-target'}})

      expect(input).toMatchObject({cmsHubId: 'hub-1', label: 'B', locale: 'en_US', tone: 'tone-target'})
    })
  })

  describe('extension-instance', () => {
    it('maps the (remapped) extension and release ids into the create payload', () => {
      const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])
      const input = def.buildCreate({
        env: {},
        extension: {id: 'ext-target'},
        extensionRelease: {id: 'rel-target'},
        label: 'I',
      })

      expect(input).toMatchObject({
        cmsHubId: 'hub-1',
        extensionId: 'ext-target',
        extensionReleaseId: 'rel-target',
        label: 'I',
      })
    })
  })
})
