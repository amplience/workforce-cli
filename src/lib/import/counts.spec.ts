import {describe, expect, it} from 'vitest'

import {countsLine, emptyCounts, tally} from './counts.js'

describe('import counts', () => {
  it('emptyCounts starts every action at zero', () => {
    expect(emptyCounts()).toEqual({created: 0, deleted: 0, failed: 0, skipped: 0, updated: 0})
  })

  it('tally increments the matching action', () => {
    const counts = emptyCounts()
    tally(counts, 'created')
    tally(counts, 'created')
    tally(counts, 'updated')
    tally(counts, 'deleted')
    tally(counts, 'skipped')
    tally(counts, 'failed')
    expect(counts).toEqual({created: 2, deleted: 1, failed: 1, skipped: 1, updated: 1})
  })

  it('tally ignores the none action', () => {
    const counts = emptyCounts()
    tally(counts, 'none')
    expect(counts).toEqual({created: 0, deleted: 0, failed: 0, skipped: 0, updated: 0})
  })

  it('countsLine formats the five actions in a stable order', () => {
    expect(countsLine({created: 1, deleted: 5, failed: 2, skipped: 3, updated: 4})).toBe(
      '1 created, 4 updated, 5 deleted, 3 skipped, 2 failed',
    )
  })
})
