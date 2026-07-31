import {describe, expect, it} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {renderBrands} from './list.presenter.js'

describe('renderBrands', () => {
  let originalColumns: string | undefined

  const brand: Brand = {
    brandName: 'Acme',
    brandRuleExclusions: [],
    brandRuleSubstitutions: [],
    brandValues: [],
    id: 'brand-1',
    label: 'Acme Voice',
    locale: 'en_GB',
    tone: {id: 'tone-1', label: 'Friendly'},
  }

  it('renders brands in a table', () => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    try {
      expect(renderBrands([brand])).toMatchInlineSnapshot(`
        "
          ┌────────────────────────────┬────────────────────────┬────────────────────┬──────────┬────────────────────┐
          │             ID             │         Label          │     Brand name     │  Locale  │        Tone        │
          ├────────────────────────────┼────────────────────────┼────────────────────┼──────────┼────────────────────┤
          │ brand-1                    │ Acme Voice             │ Acme               │ en_GB    │ Friendly           │
          └────────────────────────────┴────────────────────────┴────────────────────┴──────────┴────────────────────┘"
      `)
    } finally {
      process.env.COLUMNS = originalColumns
    }
  })

  it('renders a message when there are no brands', () => {
    expect(renderBrands([])).to.equal('No brands found.')
  })
})
