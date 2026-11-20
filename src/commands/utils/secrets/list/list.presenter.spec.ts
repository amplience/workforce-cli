import {describe, expect, it} from 'vitest'

import {renderSecretsList} from './list.presenter.js'

describe('renderSecretsList', () => {
  it('renders a message when there are no placeholders', () => {
    expect(renderSecretsList([])).toEqual('No secret placeholders found.')
  })

  it('renders a table of placeholders', () => {
    expect(renderSecretsList(['{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}', '{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}']))
      .toMatchInlineSnapshot(`
      "
        ┌─────────────────────────────────────┐
        │             Placeholder             │
        ├─────────────────────────────────────┤
        │ {{WORKFORCE_CLI:WEBHOOKS:A:SECRET}} │
        ├─────────────────────────────────────┤
        │ {{WORKFORCE_CLI:WEBHOOKS:B:SECRET}} │
        └─────────────────────────────────────┘"
    `)
  })
})
