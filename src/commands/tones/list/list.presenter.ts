import type {Tone} from '../../../types/tones.js'

import {renderTable} from '../../../lib/table.js'

export function renderTones(tones: Tone[]): string {
  if (tones.length === 0) return 'No tones of voice found.'

  return renderTable(
    [
      {label: 'ID', width: 28},
      {label: 'Label', width: 24},
      {label: 'Description', width: 40},
    ],
    tones,
    (tone) => [tone.id, tone.label ?? '', tone.description ?? ''],
  )
}
