import {describe, expect, it} from 'vitest'

import {isProblemSkip, skippedEntities, skippedRows} from './skipped-entities.js'

describe('skipped-entities', () => {
  describe('isProblemSkip', () => {
    it.each([
      [{action: 'skipped', reason: 'not valid JSON'}, true],
      [{action: 'skipped', reason: 'matched', targetId: 'id-1'}, false],
      [{action: 'skipped'}, false],
      [{action: 'failed', error: 'boom'}, false],
      [{action: 'created'}, false],
    ] as const)('classifies %j', (outcome, expected) => {
      expect(isProblemSkip(outcome)).toBe(expected)
    })
  })

  describe('skippedEntities', () => {
    it('lists the problem skips of every kind, labelled by label, falling back to the source id', () => {
      expect(
        skippedEntities([
          {
            kind: 'brand',
            outcomes: [
              {action: 'skipped', label: 'Brand A', reason: 'bad'},
              {action: 'skipped', label: 'Matched', reason: 'exists', targetId: 'id-1'},
              {action: 'created', label: 'Fine'},
            ],
          },
          {kind: 'flow', outcomes: [{action: 'skipped', reason: 'worse', sourceId: 'flow-1'}]},
        ]),
      ).toEqual([
        {kind: 'brand', label: 'Brand A', reason: 'bad'},
        {kind: 'flow', label: 'flow-1', reason: 'worse'},
      ])
    })
  })

  describe('skippedRows', () => {
    it('produces entity and reason columns', () => {
      expect(skippedRows([{kind: 'flow', label: 'A', reason: 'missing'}])).toEqual([['flow\nA', 'missing']])
    })
  })
})
