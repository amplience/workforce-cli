import {describe, expect, it} from 'vitest'

import {forEachWithProgress} from './progress-loop.js'

describe('forEachWithProgress', () => {
  it('processes each item in order and returns the results', async () => {
    const results = await forEachWithProgress(['a', 'b', 'c'], {
      label: (item) => `Processing ${item}`,
      process: async (item, index) => `${item}:${index}`,
    })

    expect(results).toEqual(['a:0', 'b:1', 'c:2'])
  })

  it('invokes onResult after each item', async () => {
    const seen: string[] = []

    await forEachWithProgress(['x', 'y'], {
      label: (item) => item,
      onResult: (result) => seen.push(result),
      process: async (item) => item.toUpperCase(),
    })

    expect(seen).toEqual(['X', 'Y'])
  })

  it('propagates errors thrown by process', async () => {
    await expect(
      forEachWithProgress(['a'], {
        label: (item) => item,
        async process() {
          throw new Error('boom')
        },
      }),
    ).rejects.toThrow('boom')
  })
})
