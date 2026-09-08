import {describe, expect, it} from 'vitest'

import type {EntityKind} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'

import {collectCleanTargets, createCollectionSnapshotter, deleteEntity} from './clean.service.js'

/** Build a collection from a map of kind to `[id, entity]` entries. */
function collectionOf(entries: Partial<Record<EntityKind, Array<[string, unknown]>>>): DependencyCollection {
  const collection: DependencyCollection = new Map()
  for (const [kind, items] of Object.entries(entries)) {
    collection.set(kind as EntityKind, new Map(items))
  }

  return collection
}

/** A collection covering every kind, including global/shared entities that must be kept. */
function fullCollection(): DependencyCollection {
  return collectionOf({
    'ai-model': [
      ['m-1', {enabled: true, id: 'm-1', label: 'Enabled model'}],
      ['m-2', {enabled: false, id: 'm-2', label: 'Disabled model'}],
    ],
    audience: [['aud-1', {id: 'aud-1', name: 'Audience'}]],
    brand: [['brand-1', {id: 'brand-1', label: 'Brand'}]],
    'custom-template': [
      ['ct-1', {cmsHub: {id: 'hub-1'}, id: 'ct-1', label: 'Hub template'}],
      ['ct-2', {cmsHub: null, id: 'ct-2', label: 'Global template'}],
      ['ct-3', {cmsHub: {id: 'other-hub'}, id: 'ct-3', label: 'Other hub template'}],
    ],
    extension: [
      ['ext-1', {cmsHub: {id: 'hub-1'}, id: 'ext-1', label: 'Hub extension'}],
      ['ext-2', {cmsHub: {id: 'other-hub'}, id: 'ext-2', label: 'Global extension'}],
    ],
    'extension-instance': [
      ['inst-1', {cmsHub: {id: 'hub-1'}, id: 'inst-1', label: 'Hub instance'}],
      ['inst-2', {cmsHub: {id: 'other-hub'}, id: 'inst-2', label: 'Other hub instance'}],
    ],
    'extension-release': [
      ['rel-1', {extension: {id: 'ext-1'}, id: 'rel-1', label: 'Hub release'}],
      ['rel-2', {extension: {id: 'ext-2'}, id: 'rel-2', label: 'Global release'}],
    ],
    flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]],
    tone: [['tone-1', {id: 'tone-1', label: 'Tone'}]],
    webhook: [['wh-1', {id: 'wh-1', label: 'Webhook'}]],
  })
}

describe('clean.service', () => {
  describe('collectCleanTargets', () => {
    it('keeps only hub-owned entities and lists disabled models to re-enable', () => {
      const plan = collectCleanTargets(fullCollection(), 'hub-1')

      expect(plan.deletions.map((target) => target.id)).toEqual([
        'flow-1',
        'inst-1',
        'rel-1',
        'ext-1',
        'wh-1',
        'ct-1',
        'brand-1',
        'tone-1',
        'aud-1',
      ])
      expect(plan.modelsToEnable.map((target) => target.id)).toEqual(['m-2'])
    })

    it('orders deletions so dependants come before their dependencies', () => {
      const plan = collectCleanTargets(fullCollection(), 'hub-1')

      expect(plan.deletions.map((target) => target.kind)).toEqual([
        'flow',
        'extension-instance',
        'extension-release',
        'extension',
        'webhook',
        'custom-template',
        'brand',
        'tone',
        'audience',
      ])
    })

    it('excludes releases of extensions owned by another hub', () => {
      const plan = collectCleanTargets(fullCollection(), 'hub-1')
      const releaseIds = plan.deletions.filter((target) => target.kind === 'extension-release').map((t) => t.id)

      expect(releaseIds).toEqual(['rel-1'])
    })

    it('labels entities by label, then name, then id', () => {
      const collection = collectionOf({
        audience: [['aud-1', {id: 'aud-1', name: 'By name'}]],
        flow: [['flow-1', {id: 'flow-1', label: 'By label'}]],
        tone: [['tone-1', {id: 'tone-1'}]],
      })

      const plan = collectCleanTargets(collection, 'hub-1')
      const byId = new Map(plan.deletions.map((target) => [target.id, target.label]))

      expect(byId.get('flow-1')).toBe('By label')
      expect(byId.get('aud-1')).toBe('By name')
      expect(byId.get('tone-1')).toBe('tone-1')
    })

    it('returns an empty plan for a hub with nothing removable', () => {
      const plan = collectCleanTargets(new Map(), 'hub-1')

      expect(plan.deletions).toEqual([])
      expect(plan.modelsToEnable).toEqual([])
    })
  })

  describe('deleteEntity', () => {
    it('throws for ai-models, which cannot be deleted', () => {
      expect(() => deleteEntity('token', 'ai-model', 'm-1')).toThrow('Cannot delete an entity of kind "ai-model"')
    })
  })

  describe('createCollectionSnapshotter', () => {
    it('serves entities from the collection and reports the rest as missing', async () => {
      const snapshotter = createCollectionSnapshotter(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))

      const {collection, missing} = await snapshotter([
        {id: 'flow-1', kind: 'flow'},
        {id: 'flow-2', kind: 'flow'},
      ])

      expect(collection.get('flow')?.get('flow-1')).toEqual({id: 'flow-1', label: 'Flow'})
      expect(collection.get('flow')?.has('flow-2')).toBe(false)
      expect(missing).toEqual([{id: 'flow-2', kind: 'flow'}])
    })
  })
})
