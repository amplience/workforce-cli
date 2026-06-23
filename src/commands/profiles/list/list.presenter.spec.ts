import {describe, expect, it} from 'vitest'

import {renderProfiles} from './list.presenter.js'

describe('renderProfiles', () => {
  it('renders a table of profiles with the default marked', () => {
    expect(renderProfiles(['dev', 'staging', 'prod'], 'dev')).toMatchInlineSnapshot(`
      "
        ┌──────────────┬─────────┐
        │ Profile Name │ Default │
        ├──────────────┼─────────┤
        │ dev          │    ✔    │
        ├──────────────┼─────────┤
        │ staging      │         │
        ├──────────────┼─────────┤
        │ prod         │         │
        └──────────────┴─────────┘"
    `)
  })
})
