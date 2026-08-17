import type {Tone} from '../../../types/tones.js'

import {renderTable} from '../../../lib/table.js'

export function renderTones(tones: Tone[]): string {
  if (tones.length === 0) return 'No tones of voice found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
      {label: 'Description', width: 40},
    ],
    tones,
    (tone) => [tone.id, tone.label ?? '', tone.description ?? ''],
  )
}
