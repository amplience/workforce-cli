import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {EntityKind} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'

import {deleteAudience} from '../../audiences/delete/delete.service.js'
import {deleteBrand} from '../../brands/delete/delete.service.js'
import {deleteCustomTemplate} from '../../custom-templates/delete/delete.service.js'
import {deleteExtension} from '../../extensions/delete/delete.service.js'
import {deleteExtensionInstance} from '../../extensions/instances/delete/delete.service.js'
import {deleteContentFlow} from '../../flows/delete/delete.service.js'
import {setContentFlowStatus} from '../../flows/flows.service.js'
import {deleteContentGenerationTone} from '../../tones/delete/delete.service.js'
import {deleteWebhookListener} from '../../webhooks/webhooks.service.js'
import {collectCleanTargets, createCollectionSnapshotter, deleteEntity} from './clean.service.js'

vi.mock('../../audiences/delete/delete.service.js', () => ({deleteAudience: vi.fn(async () => true)}))
vi.mock('../../brands/delete/delete.service.js', () => ({deleteBrand: vi.fn(async () => true)}))
vi.mock('../../custom-templates/delete/delete.service.js', () => ({deleteCustomTemplate: vi.fn(async () => true)}))
vi.mock('../../extensions/delete/delete.service.js', () => ({deleteExtension: vi.fn(async () => true)}))
vi.mock('../../extensions/instances/delete/delete.service.js', () => ({
  deleteExtensionInstance: vi.fn(async () => true),
}))
vi.mock('../../flows/delete/delete.service.js', () => ({deleteContentFlow: vi.fn(async () => true)}))
vi.mock('../../flows/flows.service.js', () => ({setContentFlowStatus: vi.fn(async () => true)}))
vi.mock('../../tones/delete/delete.service.js', () => ({deleteContentGenerationTone: vi.fn(async () => true)}))
vi.mock('../../webhooks/webhooks.service.js', () => ({deleteWebhookListener: vi.fn(async () => true)}))

const deleteAudienceMock = vi.mocked(deleteAudience)
const deleteBrandMock = vi.mocked(deleteBrand)
const deleteCustomTemplateMock = vi.mocked(deleteCustomTemplate)
const deleteExtensionMock = vi.mocked(deleteExtension)
const deleteExtensionInstanceMock = vi.mocked(deleteExtensionInstance)
const deleteContentFlowMock = vi.mocked(deleteContentFlow)
const setContentFlowStatusMock = vi.mocked(setContentFlowStatus)
const deleteContentGenerationToneMock = vi.mocked(deleteContentGenerationTone)
const deleteWebhookListenerMock = vi.mocked(deleteWebhookListener)

function collectionOf(
  entries: Array<[EntityKind, Array<Record<string, unknown> & {id: string}>]>,
): DependencyCollection {
  const collection: DependencyCollection = new Map()
  for (const [kind, items] of entries) {
    collection.set(kind, new Map(items.map((item) => [item.id, item])))
  }

  return collection
}

describe('hubs clean service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('collectCleanTargets', () => {
    it('returns everything empty for a hub with nothing on it', () => {
      const targets = collectCleanTargets(new Map(), 'hub-1')

      expect(targets.deletions).toEqual({
        audience: [],
        brand: [],
        'custom-template': [],
        extension: [],
        'extension-instance': [],
        flow: [],
        tone: [],
        webhook: [],
      })
      expect(targets.modelsToEnable).toEqual([])
      expect(targets.modelsAlreadyEnabled).toEqual([])
      expect(targets.releases).toEqual([])
    })

    it('excludes an extension owned by another hub, and collects its owned releases for backup', () => {
      const collection = collectionOf([
        [
          'extension',
          [
            {cmsHub: {id: 'hub-1'}, id: 'ext-owned', label: 'Owned'},
            {cmsHub: {id: 'other-hub'}, id: 'ext-global', label: 'Global'},
          ],
        ],
        [
          'extension-release',
          [
            {extension: {id: 'ext-owned'}, id: 'rel-owned', label: 'Owned Release'},
            {extension: {id: 'ext-global'}, id: 'rel-global', label: 'Global Release'},
          ],
        ],
      ])

      const targets = collectCleanTargets(collection, 'hub-1')

      expect(targets.deletions.extension.map((extension) => extension.id)).toEqual(['ext-owned'])
      expect(targets.releases).toEqual([{id: 'rel-owned', label: 'Owned Release'}])
    })

    it('includes every audience, brand, custom-template, extension-instance, flow, tone and webhook as-is', () => {
      const collection = collectionOf([
        ['audience', [{id: 'aud-1', label: 'Audience'}]],
        ['brand', [{id: 'brand-1', label: 'Brand'}]],
        ['custom-template', [{cmsHub: {id: 'hub-1'}, id: 'tmpl-1', label: 'Template'}]],
        ['extension-instance', [{id: 'inst-1', label: 'Instance'}]],
        ['flow', [{id: 'flow-1', label: 'Flow', status: 'ENABLED'}]],
        ['tone', [{id: 'tone-1', label: 'Tone'}]],
        ['webhook', [{id: 'hook-1', label: 'Webhook'}]],
      ])

      const targets = collectCleanTargets(collection, 'hub-1')

      expect(targets.deletions.audience.map((entity) => entity.id)).toEqual(['aud-1'])
      expect(targets.deletions.brand.map((entity) => entity.id)).toEqual(['brand-1'])
      expect(targets.deletions['custom-template'].map((entity) => entity.id)).toEqual(['tmpl-1'])
      expect(targets.deletions['extension-instance'].map((entity) => entity.id)).toEqual(['inst-1'])
      expect(targets.deletions.flow.map((entity) => entity.id)).toEqual(['flow-1'])
      expect(targets.deletions.tone.map((entity) => entity.id)).toEqual(['tone-1'])
      expect(targets.deletions.webhook.map((entity) => entity.id)).toEqual(['hook-1'])
    })

    it('excludes public custom templates installed on every hub, and those owned by another hub', () => {
      const collection = collectionOf([
        [
          'custom-template',
          [
            {cmsHub: {id: 'hub-1'}, id: 'tmpl-owned', label: 'Owned'},
            {cmsHub: null, id: 'tmpl-public', label: 'Public'},
            {cmsHub: {id: 'other-hub'}, id: 'tmpl-other', label: 'Other Hub'},
          ],
        ],
      ])

      const targets = collectCleanTargets(collection, 'hub-1')

      expect(targets.deletions['custom-template'].map((entity) => entity.id)).toEqual(['tmpl-owned'])
    })

    it('splits ai-models into to-enable (disabled) and already-enabled', () => {
      const collection = collectionOf([
        [
          'ai-model',
          [
            {enabled: false, id: 'model-1', label: 'Disabled Model'},
            {enabled: true, id: 'model-2', label: 'Enabled Model'},
          ],
        ],
      ])

      const targets = collectCleanTargets(collection, 'hub-1')

      expect(targets.modelsToEnable.map((model) => model.id)).toEqual(['model-1'])
      expect(targets.modelsAlreadyEnabled.map((model) => model.id)).toEqual(['model-2'])
    })
  })

  describe('deleteEntity', () => {
    it('disables a flow before deleting it when it is not already disabled', async () => {
      await deleteEntity('token', 'flow', {id: 'flow-1', status: 'ENABLED'})

      expect(setContentFlowStatusMock).toHaveBeenCalledExactlyOnceWith('token', 'flow-1', 'DISABLED')
      expect(deleteContentFlowMock).toHaveBeenCalledExactlyOnceWith('token', 'flow-1')
    })

    it('does not re-disable a flow that is already disabled', async () => {
      await deleteEntity('token', 'flow', {id: 'flow-1', status: 'DISABLED'})

      expect(setContentFlowStatusMock).not.toHaveBeenCalled()
      expect(deleteContentFlowMock).toHaveBeenCalledExactlyOnceWith('token', 'flow-1')
    })

    it.each([
      ['audience', deleteAudienceMock] as const,
      ['brand', deleteBrandMock] as const,
      ['custom-template', deleteCustomTemplateMock] as const,
      ['extension', deleteExtensionMock] as const,
      ['extension-instance', deleteExtensionInstanceMock] as const,
      ['tone', deleteContentGenerationToneMock] as const,
      ['webhook', deleteWebhookListenerMock] as const,
    ])('dispatches %s to its delete function', async (kind, mock) => {
      await deleteEntity('token', kind, {id: 'entity-1'})

      expect(mock).toHaveBeenCalledExactlyOnceWith('token', 'entity-1')
    })
  })

  describe('createCollectionSnapshotter', () => {
    it('serves entities from the given collection without any further fetch', async () => {
      const collection = collectionOf([['flow', [{id: 'flow-1', label: 'Flow'}]]])
      const snapshotter = createCollectionSnapshotter(collection)

      const {collection: result, missing} = await snapshotter([{id: 'flow-1', kind: 'flow'}])

      expect(result.get('flow')?.get('flow-1')).toEqual({id: 'flow-1', label: 'Flow'})
      expect(missing).toEqual([])
    })

    it('reports a ref not present in the collection as missing', async () => {
      const snapshotter = createCollectionSnapshotter(new Map())

      const {collection: result, missing} = await snapshotter([{id: 'flow-1', kind: 'flow'}])

      expect(result.size).toEqual(0)
      expect(missing).toEqual([{id: 'flow-1', kind: 'flow'}])
    })

    it('reports progress for each ref', async () => {
      const collection = collectionOf([
        [
          'flow',
          [
            {id: 'flow-1', label: 'A'},
            {id: 'flow-2', label: 'B'},
          ],
        ],
      ])
      const snapshotter = createCollectionSnapshotter(collection)
      const onProgress = vi.fn()

      await snapshotter(
        [
          {id: 'flow-1', kind: 'flow'},
          {id: 'flow-2', kind: 'flow'},
        ],
        onProgress,
      )

      expect(onProgress).toHaveBeenNthCalledWith(1, {index: 0, ref: {id: 'flow-1', kind: 'flow'}, total: 2})
      expect(onProgress).toHaveBeenNthCalledWith(2, {index: 1, ref: {id: 'flow-2', kind: 'flow'}, total: 2})
    })
  })
})
