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

  it('reuses an extension lacking READ permission on its own cmsHub, without needing an instances file', async () => {
    const create = vi.fn()
    const globalExtensionIds = new Set<string>()
    const def = createExtensionImporter({...noopTransport(), create}, 'hub-1', () => [], globalExtensionIds)
    const index = buildExistingIndex<Extension>([], (e) => e.label)

    const outcome = await importItem(
      def,
      {cmsHub: {id: 'hub-1', userPermissions: []}, id: 'e-noread', label: 'Ext'},
      ctx(index),
      emptyCounts(),
    )

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('globally installed')
    expect(create).not.toHaveBeenCalled()
    // Shared with the extension-release importer so its releases are skipped too.
    expect(globalExtensionIds.has('e-noread')).toBe(true)
  })

  it('creates an extension whose cmsHub has no userPermissions field (older export)', async () => {
    const create = vi.fn(async () => extensionEntity('e1', 'Ext', 'hub-1'))
    const def = createExtensionImporter({...noopTransport(), create}, 'hub-1', () => [])
    const index = buildExistingIndex<Extension>([], (e) => e.label)

    const outcome = await importItem(
      def,
      {cmsHub: {id: 'other-hub'}, id: 'e1', label: 'Ext'},
      ctx(index),
      emptyCounts(),
    )

    expect(outcome.action).toEqual('created')
    expect(create).toHaveBeenCalledOnce()
  })
})
