import {describe, expect, it, vi} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, importItem} from '../engine.js'
import {createExtensionImporter} from './extension.js'
import {ctx, noopTransport} from './importer-test-utils.js'

const extensionEntity = (id: string, label: string, hubId: string): Extension =>
  ({cmsHub: {id: hubId}, id, label}) as Extension

describe('extension importer', () => {
  it('reuses an extension owned by another hub', async () => {
    const update = vi.fn()
    const def = createExtensionImporter({...noopTransport(), update}, 'hub-1', () => [])
    const index = buildExistingIndex([extensionEntity('e1', 'Ext', 'other-hub')], (e) => e.label)

    const outcome = await importItem(def, {label: 'Ext'}, ctx(index), emptyCounts())

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('globally installed')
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

  it('includes visibility in the create payload', () => {
    const def = createExtensionImporter(noopTransport(), 'hub-1', () => [])

    expect(def.buildCreate({label: 'Ext', visibility: 'UNLISTED'})).toMatchObject({
      cmsHubId: 'hub-1',
      description: '',
      icon: '',
      label: 'Ext',
      url: '',
      visibility: 'UNLISTED',
    })
  })

  it('skips an externally-managed (global) extension as external but keeps its id', async () => {
    const create = vi.fn()
    const update = vi.fn()
    const def = createExtensionImporter({...noopTransport(), create, update}, 'hub-1', () => [], new Set(['e-global']))
    const index = buildExistingIndex<Extension>([], (e) => e.label)
    const context = ctx(index)

    const outcome = await importItem(def, {id: 'e-global', label: 'Ext'}, context, emptyCounts())

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('globally installed')
    expect(outcome.targetId).toEqual('e-global')
    expect(context.idMap.get('e-global')).toEqual('e-global')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})