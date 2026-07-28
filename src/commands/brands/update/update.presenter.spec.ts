import {describe, expect, it} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {renderUpdatedBrand} from './update.presenter.js'

describe('renderUpdatedBrand', () => {
  it('renders a brand as a key/value table with list counts', () => {
    const brand: Brand = {
      brandName: 'Acme',
      brandRuleExclusions: ['cheap'],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [{description: 'We are bold', label: 'Bold'}],
      id: 'brand-1',
      label: 'Renamed',
      locale: 'en_US',
      tone: {id: 'tone-1', label: 'Friendly'},
    }

    expect(renderUpdatedBrand(brand)).toMatchInlineSnapshot(`
      "
        ┌────────────────────┬──────────┐
        │       Brand        │          │
        ├────────────────────┼──────────┤
        │ ID                 │ brand-1  │
        ├────────────────────┼──────────┤
        │ Label              │ Renamed  │
        ├────────────────────┼──────────┤
        │ Brand name         │ Acme     │
        ├────────────────────┼──────────┤
        │ Locale             │ en_US    │
        ├────────────────────┼──────────┤
        │ Tone               │ Friendly │
        ├────────────────────┼──────────┤
        │ Values             │ 1        │
        ├────────────────────┼──────────┤
        │ Rule exclusions    │ 1        │
        ├────────────────────┼──────────┤
        │ Rule substitutions │ 1        │
        └────────────────────┴──────────┘"
    `)
  })

  it('renders empty tone and brand name when absent', () => {
    const brand: Brand = {
      brandName: null,
      brandRuleExclusions: [],
      brandRuleSubstitutions: [],
      brandValues: [],
      id: 'brand-2',
      label: 'Minimal Voice',
      locale: 'en_US',
      tone: null,
    }

    expect(renderUpdatedBrand(brand)).toMatchInlineSnapshot(`
      "
        ┌────────────────────┬───────────────┐
        │       Brand        │               │
        ├────────────────────┼───────────────┤
        │ ID                 │ brand-2       │
        ├────────────────────┼───────────────┤
        │ Label              │ Minimal Voice │
        ├────────────────────┼───────────────┤
        │ Brand name         │               │
        ├────────────────────┼───────────────┤
        │ Locale             │ en_US         │
        ├────────────────────┼───────────────┤
        │ Tone               │               │
        ├────────────────────┼───────────────┤
        │ Values             │ 0             │
        ├────────────────────┼───────────────┤
        │ Rule exclusions    │ 0             │
        ├────────────────────┼───────────────┤
        │ Rule substitutions │ 0             │
        └────────────────────┴───────────────┘"
    `)
  })
})
