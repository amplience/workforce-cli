import type {Tone} from '../../../types/tones.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/**
 * Render a created tone of voice as a Name/Value table.
 */
export function renderCreatedTone(tone: Tone): string {
  return renderKeyValueTable('Tone of voice', [
    ['ID', tone.id],
    ['Label', tone.label ?? ''],
    ['Description', tone.description ?? ''],
  ])
}
