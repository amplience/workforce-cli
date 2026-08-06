import type {Audience} from '../../../types/audiences.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** An audience as read from an exported dependency file. */
export type AudienceImportItem = {
  ageRangeMax: number
  ageRangeMin: number
  description?: string
  gender: string
  id?: string
  label: string
}

export type AudienceCreateInput = {
  ageRangeMax: number
  ageRangeMin: number
  cmsHubId: string
  description?: string
  gender: string
  label: string
}
export type AudienceUpdateInput = {
  ageRangeMax: number
  ageRangeMin: number
  description?: string
  gender: string
  id: string
  label: string
}
export type AudienceTransport = ImporterTransport<Audience, AudienceCreateInput, AudienceUpdateInput>

function toItem(parsed: unknown, location: string): AudienceImportItem {
  const data = parsed as Partial<AudienceImportItem>
  if (typeof data?.label !== 'string' || typeof data?.gender !== 'string') {
    throw new TypeError(`${location} must contain "label" and "gender" string properties`)
  }

  return {
    ageRangeMax: typeof data.ageRangeMax === 'number' ? data.ageRangeMax : 0,
    ageRangeMin: typeof data.ageRangeMin === 'number' ? data.ageRangeMin : 0,
    description: typeof data.description === 'string' ? data.description : undefined,
    gender: data.gender,
    id: typeof data.id === 'string' ? data.id : undefined,
    label: data.label,
  }
}

/** Importer for audiences — matched by label. */
export function createAudienceImporter(
  transport: AudienceTransport,
  hubId: string,
  parse: (contents: string) => AudienceImportItem[],
): ImporterDefinition<AudienceImportItem, Audience, AudienceCreateInput, AudienceUpdateInput> {
  return {
    buildCreate: (item) => ({
      ageRangeMax: item.ageRangeMax,
      ageRangeMin: item.ageRangeMin,
      cmsHubId: hubId,
      description: item.description,
      gender: item.gender,
      label: item.label,
    }),
    buildUpdate: (item, existing) => ({
      ageRangeMax: item.ageRangeMax,
      ageRangeMin: item.ageRangeMin,
      description: item.description,
      gender: item.gender,
      id: existing.id,
      label: item.label,
    }),
    existingKey: (entity) => entity.label,
    kind: 'audience',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toAudienceItem}
