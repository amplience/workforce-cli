import type {Brand} from '../../../types/brands.js'

import {renderTable} from '../../../lib/table.js'

export function renderBrands(brands: Brand[]): string {
  if (brands.length === 0) return 'No brands found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
      {label: 'Brand name', width: 20},
      {label: 'Locale', width: 10},
      {label: 'Tone', width: 20},
    ],
    brands,
    (brand) => [brand.id, brand.label, brand.brandName ?? '', brand.locale, brand.tone?.label ?? ''],
  )
}
