import {describe, expect, it} from 'vitest'

import {renderCreatedFlow} from './create.presenter.js'
import {CreatedFlow} from './create.service.js'

const flow: CreatedFlow = {
  description: 'Approves marketing content before publishing',
  id: 'flow-id-001',
  label: 'Marketing approval',
}

describe('renderCreatedFlow', () => {
  it('renders a key-value table for a created flow', () => {
    const output = renderCreatedFlow(flow)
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
    const output = renderCreatedFlow({id: 'flow-id-002', label: 'Label only'})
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
