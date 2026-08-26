import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {renderTones} from './list.presenter.js'

const sampleTone: Tone = {
  description: 'A friendly, upbeat voice',
  id: 'tone-1',
  label: 'Friendly',
}

describe('renderTones', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders a table of tones', () => {
    vi.stubEnv('COLUMNS', '200')

    const output = renderTones([sampleTone])

    expect(output).toMatchInlineSnapshot(`
      "
        ┌────────┬────────────────────────┬────────────────────────────────────────┐
        │   ID   │         Label          │              Description               │
        ├────────┼────────────────────────┼────────────────────────────────────────┤
        │ tone-1 │ Friendly               │ A friendly, upbeat voice               │
        └────────┴────────────────────────┴────────────────────────────────────────┘"
    `)
  })

  it('reports when there are no tones', () => {
    expect(renderTones([])).to.equal('No tones of voice found.')
  })
})
