import {describe, expect, it} from 'vitest'

import {mapWithConcurrency} from './concurrency.js'

describe('mapWithConcurrency', () => {
  it('returns results in input order regardless of completion order', async () => {
    const delays = [30, 10, 20]

    const results = await mapWithConcurrency(delays, 3, async (delay, index) => {
      await new Promise((resolve) => {
        setTimeout(resolve, delay)
      })
      return index
    })

    expect(results).toEqual([0, 1, 2])
  })

  it('never runs more than `concurrency` items at once', async () => {
    let active = 0
    let maxActive = 0

    await mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (item) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })
      active -= 1
      return item
    })

    expect(maxActive).toBeLessThanOrEqual(2)
  })

  it('propagates an error from any item', async () => {
    await expect(
      mapWithConcurrency([1, 2, 3], 2, async (item) => {
        if (item === 2) throw new Error('boom')
        return item
      }),
    ).rejects.toThrow('boom')
  })

  it('handles an empty array', async () => {
    const results = await mapWithConcurrency([], 5, async (item) => item)
    expect(results).toEqual([])
  })

  it('handles concurrency greater than the number of items', async () => {
    const results = await mapWithConcurrency([1, 2], 10, async (item) => item * 2)
    expect(results).toEqual([2, 4])
  })
})
