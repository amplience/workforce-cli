import {describe, expect, it} from 'vitest'

import {formatResultLines} from './import.presenter.js'

describe('custom-templates import presenter', () => {
  describe('formatResultLines', () => {
    it('describes a created template with its id', () => {
      expect(formatResultLines({action: 'created', id: 'tmpl-1', label: 'My Template'})).to.deep.equal([
        'Created template "My Template" (tmpl-1)',
      ])
    })

    it('describes an updated template with its id', () => {
      expect(formatResultLines({action: 'updated', id: 'tmpl-1', label: 'My Template'})).to.deep.equal([
        'Updated template "My Template" (tmpl-1)',
      ])
    })

    it('describes a failed template with its error', () => {
      expect(formatResultLines({action: 'failed', error: 'boom', label: 'My Template'})).to.deep.equal([
        'Failed to import template "My Template": boom',
      ])
    })

    it('returns raw lines without dry-run prefix (prefix is applied by emitActionLog)', () => {
      expect(formatResultLines({action: 'created', id: 'tmpl-1', label: 'My Template'})).to.deep.equal([
        'Created template "My Template" (tmpl-1)',
      ])
    })
  })
})
