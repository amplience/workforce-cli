import {describe, expect, it, vi} from 'vitest'

import {createSnapshotter} from './backup.service.js'
import {createResolvers} from './dependencies.service.js'

vi.mock('./dependencies.service.js', () => ({
  createResolvers: vi.fn(),
}))

const createResolversMock = vi.mocked(createResolvers)

describe('createSnapshotter', () => {
  it('groups resolved entities by kind and reports refs that fail to resolve', async () => {
    createResolversMock.mockReturnValue({
      'ai-model': vi.fn(),
      audience: vi.fn(),
      brand: vi.fn(),
      'custom-template': vi.fn(),
      extension: vi.fn(),
      'extension-instance': vi.fn(),
      'extension-release': vi.fn(),
      flow: vi.fn(async (id: string) => (id === 'missing-flow' ? undefined : {id, label: 'Flow'})),
      tone: vi.fn(),
      webhook: vi.fn(),
    })

    const snapshot = createSnapshotter('token', 'hub-1')
    const {collection, missing} = await snapshot([
      {id: 'flow-1', kind: 'flow'},
      {id: 'missing-flow', kind: 'flow'},
    ])

    expect(collection.get('flow')?.get('flow-1')).toEqual({id: 'flow-1', label: 'Flow'})
    expect(collection.get('flow')?.has('missing-flow')).toBe(false)
    expect(missing).toEqual([{id: 'missing-flow', kind: 'flow'}])
  })

  it('never follows transitive references, only the exact refs given', async () => {
    const flowResolver = vi.fn(async (id: string) => ({id, label: 'Flow'}))
    createResolversMock.mockReturnValue({
      'ai-model': vi.fn(),
      audience: vi.fn(),
      brand: vi.fn(),
      'custom-template': vi.fn(),
      extension: vi.fn(),
      'extension-instance': vi.fn(),
      'extension-release': vi.fn(),
      flow: flowResolver,
      tone: vi.fn(),
      webhook: vi.fn(),
    })

    const snapshot = createSnapshotter('token', 'hub-1')
    await snapshot([{id: 'flow-1', kind: 'flow'}])

    expect(flowResolver).toHaveBeenCalledOnce()
    expect(flowResolver).toHaveBeenCalledWith('flow-1')
  })

  it('reports progress before resolving each requested ref in order', async () => {
    createResolversMock.mockReturnValue({
      'ai-model': vi.fn(),
      audience: vi.fn(),
      brand: vi.fn(),
      'custom-template': vi.fn(),
      extension: vi.fn(),
      'extension-instance': vi.fn(),
      'extension-release': vi.fn(),
      flow: vi.fn(async (id: string) => ({id, label: 'Flow'})),
      tone: vi.fn(),
      webhook: vi.fn(),
    })
    const onProgress = vi.fn()

    await createSnapshotter('token', 'hub-1')(
      [
        {id: 'flow-1', kind: 'flow'},
        {id: 'flow-2', kind: 'flow'},
      ],
      onProgress,
    )

    expect(onProgress).toHaveBeenNthCalledWith(1, {index: 0, ref: {id: 'flow-1', kind: 'flow'}, total: 2})
    expect(onProgress).toHaveBeenNthCalledWith(2, {index: 1, ref: {id: 'flow-2', kind: 'flow'}, total: 2})
  })
})
