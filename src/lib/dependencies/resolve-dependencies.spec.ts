import {describe, expect, it, vi} from 'vitest'

import type {EntityRef} from './entity-kinds.js'
import type {Resolvers} from './resolve-dependencies.js'

import {resolveDependencies} from './resolve-dependencies.js'

const identity = async (id: string): Promise<unknown> => ({id})

function makeResolvers(overrides: Partial<Resolvers> = {}): Resolvers {
  return {
    'ai-model': async (id) => ({enabled: true, id, label: 'model'}),
    audience: identity,
    brand: identity,
    'custom-template': async (id) => ({defaultModel: {id: 'model-1'}, id}),
    extension: identity,
    'extension-instance': async (id) => ({extension: {id: 'ext-1'}, extensionRelease: {id: 'rel-1'}, id}),
    'extension-release': identity,
    flow: identity,
    tone: identity,
    webhook: identity,
    ...overrides,
  }
}

describe('resolveDependencies', () => {
  it('resolves an extension-instance and recurses to its release and extension', async () => {
    const {collection} = await resolveDependencies([{id: 'inst-1', kind: 'extension-instance'}], makeResolvers())

    expect([...(collection.get('extension-instance')?.keys() ?? [])]).toEqual(['inst-1'])
    expect([...(collection.get('extension-release')?.keys() ?? [])]).toEqual(['rel-1'])
    expect([...(collection.get('extension')?.keys() ?? [])]).toEqual(['ext-1'])
  })

  it('resolves a custom-template and recurses to its default ai-model', async () => {
    const {collection} = await resolveDependencies([{id: 'tmpl-1', kind: 'custom-template'}], makeResolvers())

    expect([...(collection.get('custom-template')?.keys() ?? [])]).toEqual(['tmpl-1'])
    expect(collection.get('ai-model')?.get('model-1')).toEqual({enabled: true, id: 'model-1', label: 'model'})
  })

  it('resolves a brand and recurses to its default tone', async () => {
    const {collection} = await resolveDependencies(
      [{id: 'brand-1', kind: 'brand'}],
      makeResolvers({brand: async (id) => ({id, tone: {id: 'tone-1'}})}),
    )

    expect([...(collection.get('brand')?.keys() ?? [])]).toEqual(['brand-1'])
    expect(collection.get('tone')?.get('tone-1')).toEqual({id: 'tone-1'})
  })

  it('resolves each unique id at most once', async () => {
    const brand = vi.fn(async (id: string) => ({id}))
    const seeds: EntityRef[] = [
      {id: 'brand-1', kind: 'brand'},
      {id: 'brand-1', kind: 'brand'},
    ]

    await resolveDependencies(seeds, makeResolvers({brand}))

    expect(brand).toHaveBeenCalledTimes(1)
  })

  it('reports a missing dependency and continues instead of failing', async () => {
    const {collection, missing} = await resolveDependencies(
      [{id: 'brand-1', kind: 'brand'}],
      makeResolvers({async brand() {}}),
    )

    expect(collection.get('brand')).toBeUndefined()
    expect(missing).toEqual([{id: 'brand-1', kind: 'brand'}])
  })

  it('still resolves other dependencies when one is missing', async () => {
    const {collection, missing} = await resolveDependencies(
      [
        {id: 'brand-1', kind: 'brand'},
        {id: 'tone-1', kind: 'tone'},
      ],
      makeResolvers({async brand() {}}),
    )

    expect(collection.get('tone')?.get('tone-1')).toEqual({id: 'tone-1'})
    expect(missing.map((ref) => ref.id)).toEqual(['brand-1'])
  })
})
