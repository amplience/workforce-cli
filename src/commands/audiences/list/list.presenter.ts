import type {Audience} from '../../../types/audiences.js'

import {renderTable} from '../../../lib/table.js'

export function renderAudiences(audiences: Audience[]): string {
  if (audiences.length === 0) return 'No audiences found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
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
