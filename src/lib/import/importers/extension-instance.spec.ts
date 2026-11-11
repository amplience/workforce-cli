import {describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../types/extensions.js'

import {buildSecretPlaceholder} from '../../secret-placeholder.js'
import {emptyCounts} from '../counts.js'
import {buildExistingIndex, findAmbiguousImportKeys, importItem} from '../engine.js'
import {
  createExtensionInstanceImporter,
  hasPlaceholderEnvSecret,
  type InstanceImportItem,
} from './extension-instance.js'
import {ctx, noopTransport} from './importer-test-utils.js'

const placeholder = buildSecretPlaceholder('EXTENSIONS', 'Ext', 'v1', 'I', 'API_KEY')

const instanceItem = (env: unknown): InstanceImportItem => ({
  env,
  extension: {id: 'ext-target'},
  extensionRelease: {id: 'rel-target'},
  label: 'I',
})

const emptyIndex = () => buildExistingIndex<ExtensionInstance>([], (instance) => instance.label)

describe('extension-instance importer', () => {
  it('detects a secret placeholder anywhere in env, but not real values or no env', () => {
    expect(hasPlaceholderEnvSecret(instanceItem({API_KEY: placeholder}))).toEqual(true)
    expect(hasPlaceholderEnvSecret(instanceItem({nested: {list: [placeholder]}}))).toEqual(true)
    expect(hasPlaceholderEnvSecret(instanceItem({URL: `https://x?key=${placeholder}`}))).toEqual(true)
    expect(hasPlaceholderEnvSecret(instanceItem({API_KEY: 'real'}))).toEqual(false)
    expect(hasPlaceholderEnvSecret(instanceItem(null))).toEqual(false)
  })

  it('skips an instance whose env still has a placeholder, whether or not it matches an existing one', () => {
    const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])
    const existing = {extension: {id: 'ext-target'}, id: 'inst-target', label: 'I'} as ExtensionInstance
    const item = instanceItem({API_KEY: placeholder})

    for (const match of [undefined, existing]) {
      expect(def.decide!(item, match, emptyIndex(), false)).toEqual({
        kind: 'skip',
        reason: 'Placeholder secret in env in the import data',
      })
    }
  })

  it('matches an existing instance in resolve-only mode even when env has a placeholder', () => {
    const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])
    const existing = {extension: {id: 'ext-target'}, id: 'inst-target', label: 'I'} as ExtensionInstance

    expect(def.decide!(instanceItem({API_KEY: placeholder}), existing, emptyIndex(), true)).toEqual({
      existing,
      kind: 'update',
    })
  })

  it('throws building the create payload when env still has a placeholder', () => {
    const def = createExtensionInstanceImporter(noopTransport(), 'hub-1', () => [])

    expect(() => def.buildCreate(instanceItem({API_KEY: placeholder}))).toThrow(/secret placeholder/)
  })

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