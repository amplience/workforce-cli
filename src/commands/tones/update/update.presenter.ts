import type {Tone} from '../../../types/tones.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/**
 * Render an updated tone of voice as a Name/Value table.
 */
export function renderUpdatedTone(tone: Tone): string {
  return renderKeyValueTable('Tone of voice', [
    ['ID', tone.id],
    ['Label', tone.label ?? ''],
    ['Description', tone.description ?? ''],
  ])
}
