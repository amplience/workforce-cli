import {describe, expect, it, vi} from 'vitest'

import type {ImporterDefinition, ImporterTransport} from './importer.js'

import {extractReferences} from '../dependencies/extract-references.js'
import {Spinner} from '../progress.js'
import {orchestrate, Stage} from './orchestrate.js'

vi.mock('../progress.js', () => ({
  Spinner: class {
    countdown() {}

    persist() {}

    start() {
      return this
    }

    stop() {}

    update() {}
  },
}))

type Entity = {id: string; label: string}

/** A parent entity referencing a child by the child's (source) id. */
type Parent = {childId: string; id: string; label: string}

function transport(overrides: Partial<ImporterTransport<Entity>> = {}): ImporterTransport<Entity> {
  return {
    create: vi.fn(async () => ({id: 'unused', label: 'x'})),
    list: vi.fn(async () => []),
    update: vi.fn(async () => ({id: 'unused', label: 'x'})),
    ...overrides,
  }
}

function baseDefinition(kind: string, transportImpl: ImporterTransport<Entity>): ImporterDefinition<Entity, Entity> {
  return {
    buildCreate: (item) => ({label: item.label}),
    buildUpdate: (item, existing) => ({id: existing.id, label: item.label}),
    existingKey: (entity) => entity.label,
    kind,
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse: () => [],
    sourceId: (item) => item.id,
    transport: transportImpl,
  }
}

describe('orchestrate', () => {
  it('threads the id-map so a later stage references an earlier stage by target id', async () => {
    const childCreate = vi.fn(async () => ({id: 'child-target', label: 'child'}))
    const childDef = baseDefinition('child', transport({create: childCreate}))

    const parentCreate = vi.fn(async () => ({id: 'parent-target', label: 'parent'}))
    const parentDef: ImporterDefinition<Parent, Entity> = {
      buildCreate: (item) => ({childId: item.childId, label: item.label}),
      buildUpdate: (item, existing) => ({childId: item.childId, id: existing.id, label: item.label}),
      existingKey: (entity) => entity.label,
      kind: 'parent',
      label: (item) => item.label,
      matchKey: (item) => item.label,
      parse: () => [],
      sourceId: (item) => item.id,
      transport: transport({create: parentCreate}) as unknown as ImporterTransport<Entity>,
    }

    const stages: Stage[] = [
      {def: childDef as unknown as Stage['def'], items: [{id: 'child-source', label: 'child'}]},
      {
        def: parentDef as unknown as Stage['def'],
        items: [{childId: 'child-source', id: 'parent-source', label: 'parent'}],
      },
    ]

    const {idMap} = await orchestrate(stages, {dryRun: false})

    expect(idMap.get('child-source')).toEqual('child-target')
    // The parent's create payload had its childId remapped to the child's target id.
    expect(parentCreate).toHaveBeenCalledWith({childId: 'child-target', label: 'parent'})
  })

  it('reports per-stage counts', async () => {
    const def = baseDefinition('thing', transport({create: vi.fn(async () => ({id: 't', label: 'a'}))}))
    const stages: Stage[] = [{def: def as unknown as Stage['def'], items: [{id: 's', label: 'a'}]}]

    const result = await orchestrate(stages, {dryRun: false})

    expect(result.stages[0]).toMatchObject({kind: 'thing'})
    expect(result.stages[0].counts.created).toEqual(1)
  })

  it('skips an item referencing an id absent from dependency data, saying why', async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const brandDef = baseDefinition(
      'brand',
      transport({create: vi.fn(async () => ({id: 'brand-target', label: 'brand'}))}),
    )
    const stages: Stage[] = [
      {
        def: brandDef as unknown as Stage['def'],
        items: [{id: 'brand-source', label: 'brand', tone: {id: missingToneId}}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: false})

    expect(result.stages[0].outcomes[0]).toMatchObject({
      action: 'skipped',
      reason: `has unresolved dependencies - tone "${missingToneId}" (not found in the dependency files)`,
    })
  })

  it("uses def.dependencyReferences to find references hidden inside a serialised field (e.g. a flow's body)", async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const flowDef: ImporterDefinition<Entity & {flowBody: string}, Entity> = {
      ...baseDefinition('flow', transport({create: vi.fn(async () => ({id: 'flow-target', label: 'flow'}))})),
      dependencyReferences: (item) => extractReferences(item.flowBody),
    }
    const stages: Stage[] = [
      {
        def: flowDef as unknown as Stage['def'],
        items: [{flowBody: JSON.stringify({toneId: missingToneId}), id: 'flow-source', label: 'flow'}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: false})

    expect(result.stages[0].outcomes[0]).toMatchObject({
      action: 'skipped',
      reason: `has unresolved dependencies - tone "${missingToneId}" (not found in the dependency files)`,
    })
  })

  it('finds no unresolved references inside a serialised field without def.dependencyReferences', async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const flowDef = baseDefinition('flow', transport({create: vi.fn(async () => ({id: 'flow-target', label: 'flow'}))}))
    const stages: Stage[] = [
      {
        def: flowDef as unknown as Stage['def'],
        items: [{flowBody: JSON.stringify({toneId: missingToneId}), id: 'flow-source', label: 'flow'}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: false})

    expect(result.stages[0].outcomes[0]).toMatchObject({action: 'created'})
  })

  it('skips an item whose dependency import failed, saying why', async () => {
    const toneId = Buffer.from('ContentGenerationTone:tone').toString('base64')
    const toneDef = baseDefinition(
      'tone',
      transport({
        create: vi.fn(async () => {
          throw new Error('API rejected tone')
        }),
      }),
    )
    const brandDef = baseDefinition(
      'brand',
      transport({create: vi.fn(async () => ({id: 'brand-target', label: 'brand'}))}),
    )
    const stages: Stage[] = [
      {def: toneDef as unknown as Stage['def'], items: [{id: toneId, label: 'tone'}]},
      {
        def: brandDef as unknown as Stage['def'],
        items: [{id: 'brand-source', label: 'brand', tone: {id: toneId}}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: false})

    expect(result.stages[1].outcomes[0]).toMatchObject({
      action: 'skipped',
      reason: `has unresolved dependencies - tone "${toneId}" (import failed - API rejected tone)`,
    })
  })

  it('skips an item whose dependency cannot be matched during a dry run, saying why', async () => {
    const toneId = Buffer.from('ContentGenerationTone:tone').toString('base64')
    const toneDef: ImporterDefinition<Entity, Entity> = {
      ...baseDefinition('tone', transport()),
      decide: () => ({kind: 'skip', reason: 'matches more than one existing tone on the hub'}),
    }
    const brandDef = baseDefinition(
      'brand',
      transport({create: vi.fn(async () => ({id: 'brand-target', label: 'brand'}))}),
    )
    const stages: Stage[] = [
      {def: toneDef as unknown as Stage['def'], items: [{id: toneId, label: 'tone'}]},
      {
        def: brandDef as unknown as Stage['def'],
        items: [{id: 'brand-source', label: 'brand', tone: {id: toneId}}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: true})

    expect(result.stages[1].outcomes[0]).toMatchObject({
      action: 'skipped',
      reason: `has unresolved dependencies - tone "${toneId}" (matches more than one existing tone on the hub)`,
    })
  })

  it('gates items in knownUnresolved, using the reasons they already carry', async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const brandCreate = vi.fn(async () => ({id: 'brand-target', label: 'brand'}))
    const brandDef = baseDefinition('brand', transport({create: brandCreate}))
    const blocked = {id: 'brand-1', label: 'blocked', tone: {id: missingToneId}}
    const fine = {id: 'brand-2', label: 'fine'}
    const stages: Stage[] = [{def: brandDef as unknown as Stage['def'], items: [blocked, fine]}]
    const known = [{id: missingToneId, kind: 'tone' as const, reason: 'pre-scanned'}]

    const result = await orchestrate(stages, {dryRun: false, knownUnresolved: new Map([[blocked, known]])})

    expect(brandCreate).toHaveBeenCalledTimes(1)
    expect(result.stages[0].outcomes[0]).toMatchObject({
      action: 'skipped',
      reason: `has unresolved dependencies - tone "${missingToneId}" (pre-scanned)`,
    })
    expect(result.stages[0].outcomes[1]).toMatchObject({action: 'created'})
  })

  it('skips an item with an unresolved reference instead of importing it, and cascades to its dependants', async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const brandId = Buffer.from('ContentGenerationBrandVoice:src').toString('base64')
    const brandCreate = vi.fn(async () => ({id: 'brand-target', label: 'brand'}))
    const brandList = vi.fn(async () => [])
    const brandDef = baseDefinition('brand', transport({create: brandCreate, list: brandList}))
    const flowCreate = vi.fn(async () => ({id: 'flow-target', label: 'flow'}))
    const flowDef = baseDefinition('flow', transport({create: flowCreate}))
    const stages: Stage[] = [
      {
        def: brandDef as unknown as Stage['def'],
        items: [{id: brandId, label: 'brand', tone: {id: missingToneId}}],
      },
      {def: flowDef as unknown as Stage['def'], items: [{brand: {id: brandId}, id: 'flow-source', label: 'flow'}]},
    ]

    const result = await orchestrate(stages, {dryRun: false})

    expect(brandCreate).not.toHaveBeenCalled()
    expect(flowCreate).not.toHaveBeenCalled()
    expect(result.stages[0].outcomes[0]).toMatchObject({action: 'skipped'})
    expect(result.stages[0].counts.skipped).toEqual(1)
    expect(result.idMap.has(brandId)).toEqual(false)
  })

  it('does not gate stages that only resolve their items', async () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const brandDef = baseDefinition('brand', transport({list: vi.fn(async () => [{id: 'brand-existing', label: 'brand'}])}))
    const stages: Stage[] = [
      {
        def: brandDef as unknown as Stage['def'],
        items: [{id: 'brand-source', label: 'brand', tone: {id: missingToneId}}],
      },
    ]

    const result = await orchestrate(stages, {dryRun: false, resolveOnly: true})

    expect(result.stages[0].outcomes[0]).toMatchObject({action: 'skipped', targetId: 'brand-existing'})
    expect(result.idMap.get('brand-source')).toEqual('brand-existing')
  })

  it('remaps references before loadExisting runs so it sees target ids', async () => {
    const childDef = baseDefinition(
      'child',
      transport({create: vi.fn(async () => ({id: 'child-target', label: 'child'}))}),
    )

    const seenChildIds: string[] = []
    const parentDef: ImporterDefinition<Parent, Entity> = {
      buildCreate: (item) => ({childId: item.childId, label: item.label}),
      buildUpdate: (item, existing) => ({childId: item.childId, id: existing.id, label: item.label}),
      existingKey: (entity) => entity.label,
      kind: 'parent',
      label: (item) => item.label,
      async loadExisting(items) {
        for (const item of items) seenChildIds.push(item.childId)
        return {get: () => ({}) as never, isAmbiguous: () => false}
      },
      matchKey: (item) => item.label,
      parse: () => [],
      sourceId: (item) => item.id,
      transport: transport() as unknown as ImporterTransport<Entity>,
    }

    const stages: Stage[] = [
      {def: childDef as unknown as Stage['def'], items: [{id: 'child-source', label: 'child'}]},
      {
        def: parentDef as unknown as Stage['def'],
        items: [{childId: 'child-source', id: 'parent-source', label: 'parent'}],
      },
    ]

    await orchestrate(stages, {dryRun: false})

    // loadExisting must see the child's target id (remapped), not the source id.
    expect(seenChildIds).toEqual(['child-target'])
  })

  it('remaps a dry-run created child to a placeholder so a later stage does not see the source id', async () => {
    const childCreate = vi.fn(async () => ({id: 'child-target', label: 'child'}))
    const childDef = baseDefinition('child', transport({create: childCreate}))

    const seenChildIds: string[] = []
    const parentDef: ImporterDefinition<Parent, Entity> = {
      buildCreate: (item) => ({childId: item.childId, label: item.label}),
      buildUpdate: (item, existing) => ({childId: item.childId, id: existing.id, label: item.label}),
      existingKey: (entity) => entity.label,
      kind: 'parent',
      label: (item) => item.label,
      async loadExisting(items) {
        for (const item of items) seenChildIds.push(item.childId)
        return {get: () => ({}) as never, isAmbiguous: () => false}
      },
      matchKey: (item) => item.label,
      parse: () => [],
      sourceId: (item) => item.id,
      transport: transport() as unknown as ImporterTransport<Entity>,
    }

    const stages: Stage[] = [
      {def: childDef as unknown as Stage['def'], items: [{id: 'child-source', label: 'child'}]},
      {
        def: parentDef as unknown as Stage['def'],
        items: [{childId: 'child-source', id: 'parent-source', label: 'parent'}],
      },
    ]

    await orchestrate(stages, {dryRun: true})

    // Nothing is created in a dry run, so the child has no real target id. It must
    // still be remapped (to a placeholder) so the parent's loadExisting does not
    // fall back to the source id — which, with global node ids, would resolve to
    // the source entity and misreport a new child as an update.
    expect(childCreate).not.toHaveBeenCalled()
    expect(seenChildIds).toEqual(['__workforce-dry-run__:child-source'])
  })

  it('calls onStageStart once per stage with its kind and item count', async () => {
    const def = baseDefinition('thing', transport({create: vi.fn(async () => ({id: 't', label: 'a'}))}))
    const stages: Stage[] = [
      {
        def: def as unknown as Stage['def'],
        items: [
          {id: 's1', label: 'a'},
          {id: 's2', label: 'b'},
        ],
      },
    ]

    const onStageStart = vi.fn()
    await orchestrate(stages, {dryRun: false, onStageStart})

    expect(onStageStart).toHaveBeenCalledTimes(1)
    expect(onStageStart).toHaveBeenCalledWith('thing', 2, expect.any(Spinner))
  })

  it('calls onStagePlanned with entities that will be overwritten and entities that will be reused as-is', async () => {
    const def: ImporterDefinition<Entity, Entity> = {
      ...baseDefinition('thing', transport({list: vi.fn(async () => [{id: 'existing-update', label: 'update-me'}])})),
      decide: (item, existing) =>
        item.label === 'reuse-me'
          ? {existing: {id: 'existing-reuse', label: 'reuse-me'}, kind: 'reuse', reason: 'managed externally'}
          : {existing: existing as Entity, kind: 'update'},
    }
    const stages: Stage[] = [
      {
        def: def as unknown as Stage['def'],
        items: [
          {id: 'update-source', label: 'update-me'},
          {id: 'reuse-source', label: 'reuse-me'},
        ],
      },
    ]

    const onStagePlanned = vi.fn(async () => {})
    await orchestrate(stages, {dryRun: false, onStagePlanned})

    expect(onStagePlanned).toHaveBeenCalledWith(
      'thing',
      [
        {id: 'existing-update', label: 'update-me'},
        {id: 'existing-reuse', label: 'reuse-me'},
      ],
      expect.any(Spinner),
    )
  })

  it('calls onResult once per item with its stage kind and outcome', async () => {
    const def = baseDefinition('thing', transport({create: vi.fn(async () => ({id: 't', label: 'a'}))}))
    const stages: Stage[] = [{def: def as unknown as Stage['def'], items: [{id: 's', label: 'a'}]}]

    const onResult = vi.fn()
    await orchestrate(stages, {dryRun: false, onResult})

    expect(onResult).toHaveBeenCalledTimes(1)
    const [kind, outcome] = onResult.mock.calls[0]
    expect(kind).toEqual('thing')
    expect(outcome).toMatchObject({action: 'created', label: 'a'})
  })
})
