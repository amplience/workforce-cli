import type {Audience} from '../../../types/audiences.js'

import {renderTable} from '../../../lib/table.js'

export function renderAudiences(audiences: Audience[]): string {
  if (audiences.length === 0) return 'No audiences found.'

  return renderTable(
    [
      {label: 'ID', width: 28},
      {label: 'Label', width: 24},
      {label: 'Gender', width: 14},
      {label: 'Min age', width: 9},
      {label: 'Max age', width: 9},
      {label: 'Description', width: 30},
    ],
    audiences,
    (audience) => [
      audience.id,
      audience.label,
      audience.gender,
      String(audience.ageRangeMin),
      String(audience.ageRangeMax),
      audience.description ?? '',
    ],
  )
}
