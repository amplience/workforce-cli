import type {Brand} from '../../../types/brands.js'

import {fetchBrands} from '../brands.service.js'

/**
 * Fetch the brands to export for the given hub. Every brand carries its
 * referenced tone of voice (id, label and description), so an export is
 * self-contained: `brands import --with-dependencies` can recreate any missing
 * tones on the target hub without a separate tones export.
 */
export async function fetchBrandsForExport(token: string, hubId: string): Promise<Brand[]> {
  return fetchBrands(token, hubId)
}
