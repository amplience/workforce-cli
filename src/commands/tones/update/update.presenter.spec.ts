import {describe, expect, it} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {renderUpdatedTone} from './update.presenter.js'

const tone: Tone = {
  description: 'Updated description',
  id: 'tone-1',
  label: 'Updated label',
}

describe('renderUpdatedTone', () => {
  it('renders a key-value table for an updated tone of voice', () => {
    const output = renderUpdatedTone(tone)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Updated label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Updated description │
        └───────────────┴─────────────────────┘"
    `)
  })
})
