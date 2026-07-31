import type {Brand} from '../../../types/brands.js'

import {renderKeyValueTable} from '../../../lib/table.js'

export function renderCreatedBrand(brand: Brand): string {
  return renderKeyValueTable('Brand', [
    ['ID', brand.id],
    ['Label', brand.label],
    ['Brand name', brand.brandName ?? ''],
    ['Locale', brand.locale],
    ['Tone', brand.tone?.label ?? ''],
    ['Values', String(brand.brandValues.length)],
    ['Rule exclusions', String(brand.brandRuleExclusions.length)],
    ['Rule substitutions', String(brand.brandRuleSubstitutions.length)],
  ])
}
