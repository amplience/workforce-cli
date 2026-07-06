import {describe, expect, it} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import {renderFlow} from './get.presenter.js'

const flow: Flow = {
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'Approves marketing content before publishing',
  flow: '{"nodes":[]}',
  id: 'flow-id-001',
  label: 'Marketing approval',
  lastRunDate: '2026-01-03T00:00:00.000Z',
  status: 'ACTIVE',
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderFlow', () => {
  it('renders a key-value table for a single flow without the flow property', () => {
    const output = renderFlow(flow)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌─────────────┬──────────────────────────────────────────────┐
        │    Flow     │                                              │
        ├─────────────┼──────────────────────────────────────────────┤
        │ ID          │ flow-id-001                                  │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Label       │ Marketing approval                           │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Description │ Approves marketing content before publishing │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Status      │ ACTIVE                                       │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Created     │ 2026-01-01T00:00:00.000Z                     │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Updated     │ 2026-01-02T00:00:00.000Z                     │
        ├─────────────┼──────────────────────────────────────────────┤
        │ Last Run    │ 2026-01-03T00:00:00.000Z                     │
        └─────────────┴──────────────────────────────────────────────┘"
    `)
    expect(output).not.to.contain('{"nodes":[]}')
  })
})
