import {beforeEach, describe, expect, it} from 'vitest'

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
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    return () => {
      process.env.COLUMNS = originalColumns
    }
  })

  it('renders a message when there are no audiences', () => {
    expect(renderAudiences([])).toEqual('No audiences found.')
  })

  it('renders audiences in a table', () => {
    expect(renderAudiences([sampleAudience])).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬──────────────┬─────────┬─────────┬──────────────────────────────┐
        │             ID             │         Label          │    Gender    │ Min age │ Max age │         Description          │
        ├────────────────────────────┼────────────────────────┼──────────────┼─────────┼─────────┼──────────────────────────────┤
        │ aud-1                      │ My Audience            │ female       │ 25      │ 45      │ Young professionals          │
        └────────────────────────────┴────────────────────────┴──────────────┴─────────┴─────────┴──────────────────────────────┘"
    `)
  })
})
