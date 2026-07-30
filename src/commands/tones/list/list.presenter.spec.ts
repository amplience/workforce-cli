import {describe, expect, it} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {renderTones} from './list.presenter.js'

const sampleTone: Tone = {
  description: 'A friendly, upbeat voice',
  id: 'tone-1',
  label: 'Friendly',
}

describe('renderTones', () => {
  let originalColumns: string | undefined

  it('renders a table of tones', () => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

    const output = renderTones([sampleTone])
    process.env.COLUMNS = originalColumns

    expect(output).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────────────────────────────────┐
        │             ID             │         Label          │              Description               │
        ├────────────────────────────┼────────────────────────┼────────────────────────────────────────┤
        │ tone-1                     │ Friendly               │ A friendly, upbeat voice               │
        └────────────────────────────┴────────────────────────┴────────────────────────────────────────┘"
    `)
  })

  it('reports when there are no tones', () => {
    expect(renderTones([])).to.equal('No tones of voice found.')
  })
})
