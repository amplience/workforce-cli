import {describe, expect, it} from 'vitest'

import {formatResultLines} from './import.presenter.js'

describe('tones import presenter', () => {
  describe('formatResultLines', () => {
    it('describes a created tone', () => {
      expect(formatResultLines({action: 'created', label: 'Formal'})).to.deep.equal(['Created tone "Formal"'])
    })

    it('describes an updated tone', () => {
      expect(formatResultLines({action: 'updated', label: 'Formal'})).to.deep.equal(['Updated tone "Formal"'])
    })

    it('describes a skipped tone', () => {
      expect(formatResultLines({action: 'skipped', label: 'Formal'})).to.deep.equal([
        'Skipped tone "Formal" (use --replace to overwrite)',
      ])
    })

    it('describes a failed tone with its error', () => {
      expect(formatResultLines({action: 'failed', error: 'boom', label: 'Formal'})).to.deep.equal([
        'Failed to import tone "Formal": boom',
      ])
    })

    it('returns raw lines without dry-run prefix (prefix is applied by emitActionLog)', () => {
      expect(formatResultLines({action: 'created', label: 'Formal'})).to.deep.equal(['Created tone "Formal"'])
    })
  })
})
