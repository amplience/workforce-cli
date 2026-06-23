import {describe, expect, it} from 'vitest'

import type {Flow} from '../../../lib/flows.js'

import {renderFlows} from './list.presenter.js'

const flow: Flow = {
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'Approve and publish marketing content',
  flow: 'approval',
  id: 'flow-id-001',
  label: 'Marketing approval',
  lastRunDate: '2026-01-03T00:00:00.000Z',
  status: 'ACTIVE',
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderFlows', () => {
  it('renders a table of flows', () => {
    expect(renderFlows([flow])).toMatchInlineSnapshot(`
      "
        ┌─────────────┬───────────┬──────┬────────────┬────────────┬────────────┐
        │     ID      │   Label   │ Stat │  Created   │  Last Run  │  Updated   │
        │             │           │  us  │            │            │            │
        ├─────────────┼───────────┼──────┼────────────┼────────────┼────────────┤
        │ flow-id-001 │ Marketing │ ACTI │ 2026-01-01 │ 2026-01-03 │ 2026-01-02 │
        │             │ approval  │ VE   │ T00:00:00. │ T00:00:00. │ T00:00:00. │
        │             │           │      │ 000Z       │ 000Z       │ 000Z       │
        └─────────────┴───────────┴──────┴────────────┴────────────┴────────────┘"
    `)
  })

  it('returns a message when there are no flows', () => {
    expect(renderFlows([])).toMatchInlineSnapshot(`"No flows found."`)
  })
})
