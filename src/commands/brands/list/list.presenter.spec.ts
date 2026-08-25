import {afterEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {renderBrands} from './list.presenter.js'

describe('renderBrands', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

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
    vi.stubEnv('COLUMNS', '200')
    expect(renderBrands([brand])).toMatchInlineSnapshot(`
        "
          ┌─────────┬────────────────────────┬────────────────────┬──────────┬────────────────────┐
          │   ID    │         Label          │     Brand name     │  Locale  │        Tone        │
          ├─────────┼────────────────────────┼────────────────────┼──────────┼────────────────────┤
          │ brand-1 │ Acme Voice             │ Acme               │ en_GB    │ Friendly           │
          └─────────┴────────────────────────┴────────────────────┴──────────┴────────────────────┘"
      `)
  })

  it('renders a message when there are no brands', () => {
    expect(renderBrands([])).to.equal('No brands found.')
  })
})
