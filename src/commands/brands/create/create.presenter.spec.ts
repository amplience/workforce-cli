import {describe, expect, it} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {renderCreatedBrand} from './create.presenter.js'

describe('renderCreatedBrand', () => {
  it('renders a brand as a key/value table with list counts', () => {
    const brand: Brand = {
      brandName: 'Acme',
      brandRuleExclusions: ['cheap'],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [
        {description: 'We are bold', label: 'Bold'},
        {description: 'We are clear', label: 'Clear'},
      ],
      id: 'brand-1',
      label: 'Acme Voice',
      locale: 'en_GB',
      tone: {id: 'tone-1', label: 'Friendly'},
    }

    expect(renderCreatedBrand(brand)).toMatchInlineSnapshot(`
      "
        ┌────────────────────┬────────────┐
        │       Brand        │            │
        ├────────────────────┼────────────┤
        │ ID                 │ brand-1    │
        ├────────────────────┼────────────┤
        │ Label              │ Acme Voice │
        ├────────────────────┼────────────┤
        │ Brand name         │ Acme       │
        ├────────────────────┼────────────┤
        │ Locale             │ en_GB      │
        ├────────────────────┼────────────┤
        │ Tone               │ Friendly   │
        ├────────────────────┼────────────┤
        │ Values             │ 2          │
        ├────────────────────┼────────────┤
        │ Rule exclusions    │ 1          │
        ├────────────────────┼────────────┤
        │ Rule substitutions │ 1          │
        └────────────────────┴────────────┘"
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

    expect(renderCreatedBrand(brand)).toMatchInlineSnapshot(`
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
