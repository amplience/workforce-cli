import {describe, expect, it} from 'vitest'

import type {ImporterDefinition, ImporterTransport} from './importer.js'

import {buildExistingIndex} from './engine.js'
import {countPlannedActions, plannedItemSkips, planOverwrites, planReuses} from './plan.js'

type Item = {id?: string; label: string}
type Entity = {id: string; label: string}

function transport(): ImporterTransport<Entity> {
  return {
    create: async () => ({id: 'new-id', label: 'x'}),
    list: async () => [],
    update: async () => ({id: 'existing-id', label: 'x'}),
  }
}

function definition(overrides: Partial<ImporterDefinition<Item, Entity>> = {}): ImporterDefinition<Item, Entity> {
  return {
    buildCreate: (item) => ({label: item.label}),
    buildUpdate: (item, existing) => ({id: existing.id, label: item.label}),
    existingKey: (entity) => entity.label,
    kind: 'thing',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse: () => [],
    sourceId: (item) => item.id,
    transport: transport(),
    ...overrides,
  }
}

describe('plan', () => {
  describe('countPlannedActions', () => {
    it('counts creates and updates, and treats everything else as skipped', () => {
      const index = buildExistingIndex<Entity>(
        [
          {id: 'existing-a', label: 'a'},
          {id: 'dup-1', label: 'amb'},
          {id: 'dup-2', label: 'amb'},
        ],
        (e) => e.label,
      )
      const importable: Item[] = [{label: 'a'}, {label: 'b'}, {label: 'amb'}]

      const result = countPlannedActions(definition(), importable, {
        importAmbiguous: new Set(['amb']),
        index,
        total: 4, // one more item than importable: blocked by an unresolved dependency
      })

      expect(result).toEqual({toCreate: 1, toSkip: 2, toUpdate: 1})
    })
  })

  describe('countPlannedActions with importer decisions', () => {
    it('counts items the importer skips or reuses as skipped', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const def = definition({
        decide: (item, existing) =>
          item.label === 'bad'
            ? {kind: 'skip', reason: 'nope'}
            : existing === undefined
              ? {kind: 'create'}
              : {existing, kind: 'reuse', reason: 'same'},
      })

      const result = countPlannedActions(def, [{label: 'a'}, {label: 'bad'}, {label: 'new'}], {
        importAmbiguous: new Set(),
        index,
        total: 3,
      })

      expect(result).toEqual({toCreate: 1, toSkip: 2, toUpdate: 0})
    })
  })

  describe('plannedItemSkips', () => {
    it('lists skip decisions and ambiguous keys, but not reused entities', () => {
      const index = buildExistingIndex<Entity>(
        [
          {id: 'existing-a', label: 'a'},
          {id: 'dup-1', label: 'amb'},
          {id: 'dup-2', label: 'amb'},
        ],
        (e) => e.label,
      )
      const def = definition({
        decide: (item, existing) =>
          item.label === 'bad'
            ? {kind: 'skip', reason: 'nope'}
            : existing === undefined
              ? {kind: 'create'}
              : {existing, kind: 'reuse', reason: 'same'},
      })

      const skips = plannedItemSkips(def, [{label: 'a'}, {label: 'bad'}, {label: 'amb'}, {label: 'new'}], {
        importAmbiguous: new Set(),
        index,
        kind: 'thing',
      })

      expect(skips).toEqual([
        {kind: 'thing', label: 'bad', reason: 'nope'},
        {kind: 'thing', label: 'amb', reason: '"amb" matches more than one existing thing on the hub'},
      ])
    })
  })

  describe('planOverwrites', () => {
    it('includes only items that would update an existing entity', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [
        {id: '1', label: 'a'}, // updates
        {id: '2', label: 'b'}, // creates
      ]

      const overwrites = planOverwrites(definition(), items, index, new Set())

      expect(overwrites).toEqual([{id: 'existing-a', label: 'a'}])
    })

    it('excludes ambiguous keys', () => {
      const index = buildExistingIndex<Entity>(
        [
          {id: '1', label: 'a'},
          {id: '2', label: 'a'},
        ],
        (e) => e.label,
      )
      const items: Item[] = [{id: 'src', label: 'a'}]

      const overwrites = planOverwrites(definition(), items, index, new Set())

      expect(overwrites).toEqual([])
    })

    it('excludes items ambiguous within the import data itself', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [
        {id: '1', label: 'a'},
        {id: '2', label: 'a'},
      ]

      const overwrites = planOverwrites(definition(), items, index, new Set(['a']))

      expect(overwrites).toEqual([])
    })

    it('de-duplicates repeated matches to the same existing entity', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [
        {id: '1', label: 'a'},
        {id: '1', label: 'a'},
      ]

      const overwrites = planOverwrites(definition(), items, index, new Set())

      expect(overwrites).toEqual([{id: 'existing-a', label: 'a'}])
    })

    it('excludes reuse decisions (a custom decide can keep an entity as-is)', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [{id: '1', label: 'a'}]

      const overwrites = planOverwrites(
        definition({decide: (_item, existing) => ({existing: existing as Entity, kind: 'reuse', reason: 'kept'})}),
        items,
        index,
        new Set(),
      )

      expect(overwrites).toEqual([])
    })
  })

  describe('planReuses', () => {
    it('includes only items whose decision is reuse', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [
        {id: '1', label: 'a'}, // reuses
        {id: '2', label: 'b'}, // creates
      ]

      const reuses = planReuses(
        definition({
          decide: (item, existing) =>
            existing === undefined ? {kind: 'create'} : {existing, kind: 'reuse', reason: 'managed externally'},
        }),
        items,
        index,
        new Set(),
      )

      expect(reuses).toEqual([{id: 'existing-a', label: 'a'}])
    })

    it('excludes update decisions', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [{id: '1', label: 'a'}]

      const reuses = planReuses(definition(), items, index, new Set())

      expect(reuses).toEqual([])
    })

    it('de-duplicates repeated matches to the same reused entity', () => {
      const index = buildExistingIndex<Entity>([{id: 'existing-a', label: 'a'}], (e) => e.label)
      const items: Item[] = [
        {id: '1', label: 'a'},
        {id: '1', label: 'a'},
      ]

      const reuses = planReuses(
        definition({decide: (_item, existing) => ({existing: existing as Entity, kind: 'reuse', reason: 'kept'})}),
        items,
        index,
        new Set(),
      )

      expect(reuses).toEqual([{id: 'existing-a', label: 'a'}])
    })
  })
})
