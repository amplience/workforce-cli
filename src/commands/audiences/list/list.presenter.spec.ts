import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {renderAudiences} from './list.presenter.js'

const sampleAudience: Audience = {
  ageRangeMax: 45,
  ageRangeMin: 25,
  description: 'Young professionals',
  gender: 'female',
  id: 'aud-1',
  label: 'My Audience',
}

describe('renderAudiences', () => {
  beforeEach(() => {
    vi.stubEnv('COLUMNS', '200')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders a message when there are no audiences', () => {
    expect(renderAudiences([])).toEqual('No audiences found.')
  })

  it('renders audiences in a table', () => {
    expect(renderAudiences([sampleAudience])).toMatchInlineSnapshot(`
      "
        ┌───────┬────────────────────────┬──────────────┬─────────┬─────────┬──────────────────────────────┐
        │  ID   │         Label          │    Gender    │ Min age │ Max age │         Description          │
        ├───────┼────────────────────────┼──────────────┼─────────┼─────────┼──────────────────────────────┤
        │ aud-1 │ My Audience            │ female       │ 25      │ 45      │ Young professionals          │
        └───────┴────────────────────────┴──────────────┴─────────┴─────────┴──────────────────────────────┘"
    `)
  })
})
