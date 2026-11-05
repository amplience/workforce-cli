import {describe, expect, it, vi} from 'vitest'

import type {Decision, ImporterDefinition, ImporterTransport} from './importer.js'

import {emptyCounts} from './counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from './engine.js'

type Item = {id?: string; label: string}
type Entity = {id: string; label: string}

function transport(overrides: Partial<ImporterTransport<Entity>> = {}): ImporterTransport<Entity> {
  return {
    create: vi.fn(async () => ({id: 'new-id', label: 'x'})),
    list: vi.fn(async () => []),
    update: vi.fn(async () => ({id: 'existing-id', label: 'x'})),
    ...overrides,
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

function makeContext(overrides: Partial<Parameters<typeof importItem>[2]> = {}) {
  return {
    cache: new Map(),
    dryRun: false,
    idMap: new Map<string, string>(),
    importAmbiguous: new Set<string>(),
    index: buildExistingIndex<Entity>([], (e) => e.label),
    ...overrides,
  }
}

describe('engine', () => {
  describe('buildExistingIndex', () => {
    it('indexes by key and marks keys shared by more than one entity ambiguous', () => {
      const index = buildExistingIndex<Entity>(
        [
          {id: '1', label: 'a'},
          {id: '2', label: 'b'},
          {id: '3', label: 'b'},
        ],
        (e) => e.label,
      )

      expect(index.get('a')?.id).toEqual('1')
      expect(index.get('b')).toBeUndefined()
      expect(index.isAmbiguous('b')).toEqual(true)
      expect(index.isAmbiguous('a')).toEqual(false)
    })
  })

  describe('findAmbiguousImportKeys', () => {
    it('flags a key with more than one distinct source id but not a repeated same-id', () => {
      const items: Item[] = [
        {id: '1', label: 'a'},
        {id: '1', label: 'a'},
        {id: '2', label: 'b'},
        {id: '3', label: 'b'},
      ]

      const ambiguous = findAmbiguousImportKeys(
        items,
        (i) => i.label,
        (i) => i.id,
      )

      expect(ambiguous.has('a')).toEqual(false)
      expect(ambiguous.has('b')).toEqual(true)
    })
  })

  describe('importItem', () => {
    it('creates when no entity matches', async () => {
      const create = vi.fn(async () => ({id: 'created-id', label: 'a'}))
      const def = definition({transport: transport({create})})
      const counts = emptyCounts()
      const ctx = makeContext()

      const outcome = await importItem(def, {id: 'src', label: 'a'}, ctx, counts)

      expect(outcome.action).toEqual('created')
      expect(outcome.targetId).toEqual('created-id')
      expect(ctx.idMap.get('src')).toEqual('created-id')
      expect(counts.created).toEqual(1)
      expect(create).toHaveBeenCalledOnce()
    })

    it('updates when an entity matches by key', async () => {
      const update = vi.fn(async () => ({id: 'existing-id', label: 'a'}))
      const def = definition({transport: transport({update})})
      const ctx = makeContext({index: buildExistingIndex<Entity>([{id: 'existing-id', label: 'a'}], (e) => e.label)})

      const outcome = await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())

      expect(outcome.action).toEqual('updated')
      expect(outcome.targetId).toEqual('existing-id')
      expect(ctx.idMap.get('src')).toEqual('existing-id')
      expect(update).toHaveBeenCalledOnce()
    })

    it('skips an ambiguous import key', async () => {
      const def = definition()
      const outcome = await importItem(
        def,
        {id: 'src', label: 'a'},
        makeContext({importAmbiguous: new Set(['a'])}),
        emptyCounts(),
      )

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toContain('more than once in the import data')
    })

    it('records no id when a dependency is skipped', async () => {
      const def = definition()
      const ctx = makeContext({importAmbiguous: new Set(['a'])})

      await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())

      expect(ctx.idMap.has('src')).toEqual(false)
    })

    it('records no id when a dependency fails', async () => {
      const create = vi.fn(async () => {
        throw new Error('boom')
      })
      const def = definition({transport: transport({create})})
      const ctx = makeContext()

      await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())

      expect(ctx.idMap.has('src')).toEqual(false)
    })

    it('skips an item with unresolved dependencies without creating it', async () => {
      const create = vi.fn(async () => ({id: 'created-id', label: 'a'}))
      const def = definition({transport: transport({create})})
      const counts = emptyCounts()
      const ctx = makeContext({unresolved: () => [{id: 'tone-1', kind: 'tone', reason: 'not found'}]})

      const outcome = await importItem(def, {id: 'src', label: 'a'}, ctx, counts)

      expect(create).not.toHaveBeenCalled()
      expect(outcome).toMatchObject({action: 'skipped', reason: 'has unresolved dependencies - tone "tone-1" (not found)',
      })
      expect(counts.skipped).toEqual(1)
      expect(ctx.idMap.has('src')).toEqual(false)
    })

    it('returns the cached outcome for a repeated source id (import-once)', async () => {
      const create = vi.fn(async () => ({id: 'created-id', label: 'a'}))
      const def = definition({transport: transport({create})})
      const ctx = makeContext()

      await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())
      const second = await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())

      expect(second.action).toEqual('created')
      expect(create).toHaveBeenCalledOnce()
    })

    it('does not mutate in a dry run but reports the outcome and counts', async () => {
      const create = vi.fn(async () => ({id: 'created-id', label: 'a'}))
      const def = definition({transport: transport({create})})
      const counts = emptyCounts()

      const outcome = await importItem(def, {id: 'src', label: 'a'}, makeContext({dryRun: true}), counts)

      expect(outcome.action).toEqual('created')
      // A dry-run create has no real target id, so a placeholder stands in for it
      // to keep dependant references from falling back to the source id.
      expect(outcome.targetId).toEqual('__workforce-dry-run__:src')
      expect(counts.created).toEqual(1)
      expect(create).not.toHaveBeenCalled()
    })

    it('records a failed outcome and continues when the transport throws', async () => {
      const create = vi.fn(async () => {
        throw new Error('boom')
      })
      const def = definition({transport: transport({create})})
      const counts = emptyCounts()

      const outcome = await importItem(def, {id: 'src', label: 'a'}, makeContext(), counts)

      expect(outcome.action).toEqual('failed')
      expect(outcome.error).toEqual('boom')
      expect(counts.failed).toEqual(1)
    })

    it('honours a decide override that reuses an existing entity', async () => {
      const update = vi.fn(async () => ({id: 'existing-id', label: 'a'}))
      const decide = (_item: Item, existing: Entity | undefined): Decision<Entity> =>
        existing ? {existing, kind: 'reuse', reason: 'already up to date'} : {kind: 'create'}
      const def = definition({decide, transport: transport({update})})
      const ctx = makeContext({index: buildExistingIndex<Entity>([{id: 'existing-id', label: 'a'}], (e) => e.label)})

      const outcome = await importItem(def, {id: 'src', label: 'a'}, ctx, emptyCounts())

      expect(outcome.action).toEqual('skipped')
      expect(outcome.reason).toEqual('already up to date')
      expect(outcome.targetId).toEqual('existing-id')
      expect(ctx.idMap.get('src')).toEqual('existing-id')
      expect(update).not.toHaveBeenCalled()
    })
  })
})
