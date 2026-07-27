import {describe, expect, it} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {renderUpdatedAudience} from './update.presenter.js'

describe('renderUpdatedAudience', () => {
  it('renders an audience as a key/value table', () => {
    const audience: Audience = {
      ageRangeMax: 40,
      ageRangeMin: 18,
      description: 'Fashion-forward shoppers',
      gender: 'female',
      id: 'aud-1',
      label: 'Renamed',
    }

    expect(renderUpdatedAudience(audience)).toMatchInlineSnapshot(`
      "
        ┌─────────────┬──────────────────────────┐
        │  Audience   │                          │
        ├─────────────┼──────────────────────────┤
        │ ID          │ aud-1                    │
        ├─────────────┼──────────────────────────┤
        │ Label       │ Renamed                  │
        ├─────────────┼──────────────────────────┤
        │ Gender      │ female                   │
        ├─────────────┼──────────────────────────┤
        │ Min age     │ 18                       │
        ├─────────────┼──────────────────────────┤
        │ Max age     │ 40                       │
        ├─────────────┼──────────────────────────┤
        │ Description │ Fashion-forward shoppers │
        └─────────────┴──────────────────────────┘"
    `)
  })

  it('renders an empty description when null', () => {
    const audience: Audience = {
      ageRangeMax: 65,
      ageRangeMin: 40,
      description: null,
      gender: 'male',
      id: 'aud-2',
      label: 'Established professionals',
    }

    expect(renderUpdatedAudience(audience)).toMatchInlineSnapshot(`
      "
        ┌─────────────┬───────────────────────────┐
        │  Audience   │                           │
        ├─────────────┼───────────────────────────┤
        │ ID          │ aud-2                     │
        ├─────────────┼───────────────────────────┤
        │ Label       │ Established professionals │
        ├─────────────┼───────────────────────────┤
        │ Gender      │ male                      │
        ├─────────────┼───────────────────────────┤
        │ Min age     │ 40                        │
        ├─────────────┼───────────────────────────┤
        │ Max age     │ 65                        │
        ├─────────────┼───────────────────────────┤
        │ Description │                           │
        └─────────────┴───────────────────────────┘"
    `)
  })
})
