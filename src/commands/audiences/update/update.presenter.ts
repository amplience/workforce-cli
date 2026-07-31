import type {Audience} from '../../../types/audiences.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/**
 * Render an updated audience as a Name/Value table. The full data is also
 * available via `--json`.
 */
export function renderUpdatedAudience(audience: Audience): string {
  return renderKeyValueTable('Audience', [
    ['ID', audience.id],
    ['Label', audience.label],
    ['Gender', audience.gender],
    ['Min age', String(audience.ageRangeMin)],
    ['Max age', String(audience.ageRangeMax)],
    ['Description', audience.description ?? ''],
  ])
}
