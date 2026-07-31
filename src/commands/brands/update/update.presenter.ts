import type {Brand} from '../../../types/brands.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/**
 * Render an updated brand as a Name/Value table. The list-typed properties are
 * summarised by their counts; the full nested data is available via `--json`.
 */
export function renderUpdatedBrand(brand: Brand): string {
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
