import {describe, expect, it} from 'vitest'

import type {FlowRun} from '../../../../lib/flows.js'

import {renderRuns} from './list.presenter.js'

const run: FlowRun = {
  attributes: [],
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'run-id-001',
  label: 'Marketing approval run',
  status: 'COMPLETED',
  tags: ['marketing', 'approval'],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderRuns', () => {
  it('renders a table of flow runs', () => {
    expect(renderRuns([run])).toMatchInlineSnapshot(`
      "
        ┌──────────────┬────────────┬───────┬─────────────┬─────────────┬─────────┐
        │      ID      │   Label    │ Statu │   Created   │   Updated   │  Tags   │
        │              │            │   s   │             │             │         │
        ├──────────────┼────────────┼───────┼─────────────┼─────────────┼─────────┤
        │ run-id-001   │ Marketing  │ COMPL │ 2026-01-01T │ 2026-01-02T │ marketi │
        │              │ approval   │ ETED  │ 00:00:00.00 │ 00:00:00.00 │ ng,     │
        │              │ run        │       │ 0Z          │ 0Z          │ approva │
        │              │            │       │             │             │ l       │
        └──────────────┴────────────┴───────┴─────────────┴─────────────┴─────────┘"
    `)
  })

  it('returns a message when there are no runs', () => {
    expect(renderRuns([])).toMatchInlineSnapshot(`"No flow runs found."`)
  })
})
