import {describe, expect, it, vi} from 'vitest'

import type {AIModel} from '../../../types/ai-models.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, importItem} from '../engine.js'
import {createAiModelImporter, toAiModelItem} from './ai-model.js'
import {ctx, noopTransport} from './importer-test-utils.js'

const aiModel = (id: string, enabled: boolean): AIModel => ({enabled, id}) as AIModel
const retiredAiModel = (id: string, enabled: boolean): AIModel =>
  ({enabled, id, lifecycle: {retirementDate: null, stage: 'RETIRED'}}) as AIModel

describe('ai-model importer', () => {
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

  it('reports a matched model as unmodified in resolve-only mode', async () => {
    const update = vi.fn()
    const def = createAiModelImporter({...noopTransport(), update}, 'hub-1', () => [])
    const index = buildExistingIndex([aiModel('m1', true)], (m) => m.id)

    const outcome = await importItem(def, {enabled: true, id: 'm1'}, {...ctx(index), resolveOnly: true}, emptyCounts())

    expect(outcome).toEqual({
      action: 'skipped',
      label: 'm1',
      reason: 'matched an existing entity on the target hub - not modified (re-run with --with-dependencies to update it)',
      sourceId: 'm1',
      targetId: 'm1',
    })
    expect(update).not.toHaveBeenCalled()
  })

  it('maps a matched model to its own id, but not a model that is skipped', async () => {
    const def = createAiModelImporter(noopTransport(), 'hub-1', () => [])
    const index = buildExistingIndex([aiModel('m1', true), retiredAiModel('m2', true)], (m) => m.id)
    const context = ctx(index)

    await importItem(def, {enabled: true, id: 'm1'}, context, emptyCounts())
    await importItem(def, {enabled: true, id: 'm2'}, context, emptyCounts())
    await importItem(def, {enabled: true, id: 'missing'}, context, emptyCounts())

    expect([...context.idMap]).toEqual([['m1', 'm1']])
  })

  it('skips a model that is not on the hub', async () => {
    const def = createAiModelImporter(noopTransport(), 'hub-1', () => [])
    const index = buildExistingIndex<AIModel>([], (m) => m.id)

    const outcome = await importItem(def, {enabled: true, id: 'missing'}, ctx(index), emptyCounts())

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('not available')
  })

  it('skips a RETIRED model even when its enabled state already matches', async () => {
    const update = vi.fn()
    const def = createAiModelImporter({...noopTransport(), update}, 'hub-1', () => [])
    const index = buildExistingIndex([retiredAiModel('m1', true)], (m) => m.id)

    const outcome = await importItem(def, {enabled: true, id: 'm1'}, ctx(index), emptyCounts())

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('deprecated')
    expect(update).not.toHaveBeenCalled()
  })

  it('keeps the lifecycle stage of an exported model, ignoring other properties', () => {
    const item = toAiModelItem({description: 'x', enabled: true, id: 'm1', lifecycle: {stage: 'RETIRED'}}, 'file')

    expect(item).toEqual({enabled: true, id: 'm1', label: undefined, lifecycle: {stage: 'RETIRED'}})
  })

  it('tolerates an item without a lifecycle', () => {
    expect(toAiModelItem({enabled: true, id: 'm1'}, 'file').lifecycle).toBeUndefined()
  })
})
