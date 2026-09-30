import {describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../types/extensions.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, importItem} from '../engine.js'
import {createExtensionReleaseImporter} from './extension-release.js'
import {ctx, noopTransport} from './importer-test-utils.js'

describe('extension-release importer', () => {
  it('matches an existing release by (extension id, label) via the per-extension loader', async () => {
    const release = {extension: {id: 'ext-target'}, id: 'rel-target', label: 'R1'} as ExtensionRelease
    const listReleases = vi.fn(async () => [release])
    const def = createExtensionReleaseImporter(noopTransport(), listReleases, () => [])

    const index = await def.loadExisting!([{extension: {id: 'ext-target'}, id: 'rel-src', label: 'R1'}], def.transport)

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
    expect(outcome.reason).toContain('globally installed')
    expect(outcome.targetId).toEqual('rel-global')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('skips a release whose own extension permissions omit READ, without an empty global set', async () => {
    const create = vi.fn()
    const update = vi.fn()
    const listReleases = vi.fn(async () => [])
    const def = createExtensionReleaseImporter({...noopTransport(), create, update}, listReleases, () => [])
    const index = buildExistingIndex<ExtensionRelease>([], (r) => r.id)

    const outcome = await importItem(
      def,
      {extension: {cmsHub: {userPermissions: ['WRITE']}, id: 'ext-public'}, id: 'rel-public', label: 'R1'},
      ctx(index),
      emptyCounts(),
    )

    expect(outcome.action).toEqual('skipped')
    expect(outcome.targetId).toEqual('rel-public')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('does not load releases for an item whose own extension permissions omit READ', async () => {
    const listReleases = vi.fn(async () => [])
    const def = createExtensionReleaseImporter(noopTransport(), listReleases, () => [])

    await def.loadExisting!(
      [{extension: {cmsHub: {userPermissions: ['WRITE']}, id: 'ext-public'}, id: 'rel-src', label: 'R1'}],
      def.transport,
    )

    expect(listReleases).not.toHaveBeenCalled()
  })

  it('loads and imports a release whose own extension permissions include READ', async () => {
    const create = vi.fn(async () => ({extension: {id: 'ext-owned'}, id: 'rel-new', label: 'R1'}) as ExtensionRelease)
    const listReleases = vi.fn(async () => [])
    const def = createExtensionReleaseImporter({...noopTransport(), create}, listReleases, () => [])
    const item = {
      extension: {cmsHub: {userPermissions: ['READ', 'WRITE']}, id: 'ext-owned'},
      id: 'rel-src',
      label: 'R1',
    }

    await def.loadExisting!([item], def.transport)
    const outcome = await importItem(
      def,
      item,
      ctx(buildExistingIndex<ExtensionRelease>([], (r) => r.id)),
      emptyCounts(),
    )

    expect(listReleases).toHaveBeenCalledWith('ext-owned')
    expect(outcome.action).toEqual('created')
    expect(create).toHaveBeenCalled()
  })

  it('falls back to the global set when a release carries no extension permissions', async () => {
    const listReleases = vi.fn(async () => [])
    const def = createExtensionReleaseImporter(noopTransport(), listReleases, () => [])

    await def.loadExisting!([{extension: {id: 'ext-1'}, id: 'rel-src', label: 'R1'}], def.transport)

    expect(listReleases).toHaveBeenCalledWith('ext-1')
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

  it('carries deprecated through to both create and update payloads', () => {
    const def = createExtensionReleaseImporter(
      noopTransport(),
      async () => [],
      () => [],
    )
    const existing = {extension: {id: 'ext-1'}, id: 'rel-target', label: 'R1'} as ExtensionRelease
    const base = {extension: {id: 'ext-1'}, id: 'rel-src', label: 'R1'}

    expect(def.buildCreate({...base, deprecated: true})).toMatchObject({deprecated: true})
    expect(def.buildUpdate({...base, deprecated: true}, existing)).toMatchObject({deprecated: true})
  })

  it('omits sourceFiles from the update unless the existing release is a draft (the API only updates them on drafts)', () => {
    const def = createExtensionReleaseImporter(
      noopTransport(),
      async () => [],
      () => [],
    )
    const sourceFiles = [{content: 'export default {}', path: 'index.js'}]
    const base = {extension: {id: 'ext-1'}, id: 'rel-src', label: 'R1', sourceFiles}
    const publishedExisting = {
      draft: false,
      extension: {id: 'ext-1'},
      id: 'rel-target',
      label: 'R1',
    } as ExtensionRelease
    const draftExisting = {draft: true, extension: {id: 'ext-1'}, id: 'rel-target', label: 'R1'} as ExtensionRelease

    expect(def.buildUpdate({...base, latest: false}, publishedExisting)).not.toHaveProperty('sourceFiles')
    expect(def.buildUpdate({...base, latest: true}, draftExisting)).toMatchObject({latest: true, sourceFiles})
  })
})
