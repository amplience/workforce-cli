import {describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../types/extensions.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from '../engine.js'
import {createExtensionInstanceImporter} from './extension-instance.js'
import {ctx, noopTransport} from './importer-test-utils.js'

describe('extension-instance importer', () => {
  it('maps the (remapped) extension and release ids into the create payload', () => {
    const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({env: {}, extension: {id: 'ext-target'}, extensionRelease: {id: 'rel-target'}, label: 'I'})

    expect(input).toMatchObject({
      cmsHubId: 'hub-1',
      extensionId: 'ext-target',
      extensionReleaseId: 'rel-target',
      label: 'I',
    })
  })

  it('does not treat same-labelled instances of different extensions as duplicates', () => {
    const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])
    const items = [
      {env: {}, extension: {id: 'ext-a'}, extensionRelease: {id: 'rel-a'}, id: 'inst-a', label: 'v1.0.0'},
      {env: {}, extension: {id: 'ext-b'}, extensionRelease: {id: 'rel-b'}, id: 'inst-b', label: 'v1.0.0'},
    ]

    const ambiguous = findAmbiguousImportKeys(items, def.matchKey, def.sourceId)

    expect(ambiguous.size).toEqual(0)
  })

  it('matches an existing instance by (extension id, label) rather than label alone', async () => {
    const update = vi.fn(async () => ({id: 'inst-b'}) as ExtensionInstance)
    const def = createExtensionInstanceImporter({...noopTransport(), update}, 'hub-1', () => [])
    const existing = [
      {extension: {id: 'ext-a'}, id: 'inst-a', label: 'v1.0.0'},
      {extension: {id: 'ext-b'}, id: 'inst-b', label: 'v1.0.0'},
    ] as ExtensionInstance[]
    const index = buildExistingIndex(existing, def.existingKey)

    const outcome = await importItem(
      def,
      {env: {}, extension: {id: 'ext-b'}, extensionRelease: {id: 'rel-b'}, id: 'inst-src', label: 'v1.0.0'},
      ctx(index),
      emptyCounts(),
    )

    expect(outcome.action).toEqual('updated')
    expect(update).toHaveBeenCalledWith(expect.objectContaining({id: 'inst-b'}))
  })
})