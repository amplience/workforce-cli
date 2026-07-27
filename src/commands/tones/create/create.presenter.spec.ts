import {describe, expect, it} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {renderCreatedTone} from './create.presenter.js'

const tone: Tone = {
  description: 'Created description',
  id: 'tone-1',
  label: 'Created label',
}

describe('renderCreatedTone', () => {
  it('renders a key-value table for a created tone of voice', () => {
    const output = renderCreatedTone(tone)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Created label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Created description │
        └───────────────┴─────────────────────┘"
    `)
  })
})
