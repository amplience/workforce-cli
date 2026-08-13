import type {Tone} from '../../../types/tones.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** A tone as read from an exported dependency file. */
export type ToneImportItem = {description?: string; id?: string; label: string}

export type ToneCreateInput = {cmsHubId: string; description: string; label: string}
export type ToneUpdateInput = {description: string; id: string; label: string}
export type ToneTransport = ImporterTransport<Tone, ToneCreateInput, ToneUpdateInput>

function toItem(parsed: unknown, location: string): ToneImportItem {
  const data = parsed as {description?: unknown; id?: unknown; label?: unknown}
  if (typeof data?.label !== 'string') {
    throw new TypeError(`${location} must contain a "label" string property`)
  }

  return {
    description: typeof data.description === 'string' ? data.description : undefined,
    id: typeof data.id === 'string' ? data.id : undefined,
    label: data.label,
  }
}

/** Importer for tones of voice — matched by label. */
export function createToneImporter(
  transport: ToneTransport,
  hubId: string,
  parse: (contents: string) => ToneImportItem[],
): ImporterDefinition<ToneImportItem, Tone, ToneCreateInput, ToneUpdateInput> {
  return {
    buildCreate: (item) => ({cmsHubId: hubId, description: item.description ?? '', label: item.label}),
    buildUpdate: (item, existing) => ({description: item.description ?? '', id: existing.id, label: item.label}),
    existingKey: (entity) => entity.label,
    kind: 'tone',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toToneItem}
