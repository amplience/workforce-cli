import {describe, expect, it} from 'vitest'

import {UpdatedFlow} from '../flows.service.js'
import {renderUpdatedFlow} from './update.presenter.js'

const flow: UpdatedFlow = {
  description: 'Approves marketing content before publishing',
  id: 'flow-id-001',
  label: 'Marketing approval',
}

describe('renderUpdatedFlow', () => {
  it('renders a key-value table for an updated flow', () => {
    const output = renderUpdatedFlow(flow)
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
        └─────────────┴──────────────────────────────────────────────┘"
    `)
  })

  it('only renders properties present in the result', () => {
    const output = renderUpdatedFlow({id: 'flow-id-002', label: 'Label only'})
    expect(output).toMatchInlineSnapshot(`
      "
        ┌───────┬─────────────┐
        │ Flow  │             │
        ├───────┼─────────────┤
        │ ID    │ flow-id-002 │
        ├───────┼─────────────┤
        │ Label │ Label only  │
        └───────┴─────────────┘"
    `)
  })
})
