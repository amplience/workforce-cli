import {describe, expect, it} from 'vitest'

import type {FlowRun} from '../../../../types/flows.js'

import {renderRun} from './get.presenter.js'

const run: FlowRun = {
  attributes: [],
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'run-id-001',
  label: 'Marketing approval run',
  status: 'COMPLETED',
  tags: ['marketing', 'approval'],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderRun', () => {
  it('renders a key-value table for a single run', () => {
    expect(renderRun(run)).toMatchInlineSnapshot(`
      "
        ┌─────────┬──────────────────────────┐
        │   Run   │                          │
        ├─────────┼──────────────────────────┤
        │ ID      │ run-id-001               │
        ├─────────┼──────────────────────────┤
        │ Label   │ Marketing approval run   │
        ├─────────┼──────────────────────────┤
        │ Status  │ COMPLETED                │
        ├─────────┼──────────────────────────┤
        │ Created │ 2026-01-01T00:00:00.000Z │
        ├─────────┼──────────────────────────┤
        │ Updated │ 2026-01-02T00:00:00.000Z │
        ├─────────┼──────────────────────────┤
        │ Tags    │ marketing, approval      │
        └─────────┴──────────────────────────┘"
    `)
  })
})
