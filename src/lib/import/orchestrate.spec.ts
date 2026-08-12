import {describe, expect, it, vi} from 'vitest'

import type {ImporterDefinition, ImporterTransport} from './importer.js'

import {orchestrate, Stage} from './orchestrate.js'

type Entity = {id: string; label: string}

/** A parent entity referencing a child by the child's (source) id. */
type Parent = {childId: string; id: string; label: string}

const encode = (value: string): string => Buffer.from(value).toString('base64')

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
        return {get() {}, isAmbiguous: () => false}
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
        return {get() {}, isAmbiguous: () => false}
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
    expect(onStageStart).toHaveBeenCalledWith('thing', 2)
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

  it('reports a stage item that references a dependency that failed to import', async () => {
    const extensionId = encode('Extension:e1')
    const childDef = baseDefinition(
      'extension',
      transport({
        create: vi.fn(async () => {
          throw new Error('boom')
        }),
      }),
    )
    const instanceDef = baseDefinition('extension-instance', transport())

    const stages: Stage[] = [
      {def: childDef as unknown as Stage['def'], items: [{id: extensionId, label: 'ext'}]},
      {
        def: instanceDef as unknown as Stage['def'],
        items: [{childId: extensionId, id: encode('ExtensionInstance:i1'), label: 'instance'}],
      },
    ]

    const {stages: results} = await orchestrate(stages, {dryRun: false})

    expect(results[0].unresolved).toEqual([])
    expect(results[1].unresolved).toEqual([
      {from: 'instance', id: extensionId, kind: 'extension', reason: 'import failed - boom'},
    ])
  })

  it('reports a reference whose dependency type was never imported', async () => {
    const toneId = encode('ContentGenerationTone:t1')
    const brandDef = baseDefinition('brand', transport({create: vi.fn(async () => ({id: 'brand-target', label: 'b'}))}))

    const stages: Stage[] = [
      {
        def: brandDef as unknown as Stage['def'],
        items: [{childId: toneId, id: encode('ContentGenerationBrandVoice:b1'), label: 'brand'}],
      },
    ]

    const {stages: results} = await orchestrate(stages, {dryRun: false})

    expect(results[0].unresolved).toEqual([
      {from: 'brand', id: toneId, kind: 'tone', reason: 'not found in the dependency files'},
    ])
  })

  it('does not report ai-model references, which are global and never remapped', async () => {
    const modelId = encode('ContentGenerationModel:m1')
    const templateDef = baseDefinition(
      'custom-template',
      transport({create: vi.fn(async () => ({id: 'ct-target', label: 'a'}))}),
    )

    const stages: Stage[] = [
      {
        def: templateDef as unknown as Stage['def'],
        items: [{childId: modelId, id: encode('ContentGenerationBriefTemplate:t1'), label: 'a'}],
      },
    ]

    const {stages: results} = await orchestrate(stages, {dryRun: false})

    expect(results[0].unresolved).toEqual([])
  })
})
