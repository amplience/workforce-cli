import type {Audience} from '../../../types/audiences.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {createAudience, fetchAllAudiences, parseAudienceFile, updateAudience} from '../audiences.service.js'

export type ImportAudience = {
  ageRangeMax: number
  ageRangeMin: number
  description?: string
  gender: string
  label: string
}

export type AudienceImportAction = 'created' | 'failed' | 'updated'

export type AudienceImportResult = {
  action: AudienceImportAction
  error?: string
  id?: string
  label: string
}

/**
 * Parse the contents of an import file into audience objects. The file may be
 * either a JSON array of audiences or newline-delimited JSON (`.jsonl`) with one
 * audience per line, as produced by `audiences export`.
 */
export function parseAudiences(contents: string): ImportAudience[] {
  return parseImportFile(contents, toImportAudience, {
    arrayTypeError: 'File must contain a JSON array of audiences',
  })
}

/**
 * Validate a parsed value as an audience and normalise it into an
 * `ImportAudience`. `location` describes where the value came from (e.g. a line
 * or array index) and is used in error messages.
 */
function toImportAudience(parsed: unknown, location: string): ImportAudience {
  const fields = parseAudienceFile(parsed)

  if (fields.label === undefined || fields.gender === undefined) {
    throw new TypeError(`${location} must contain "label" and "gender" string properties`)
  }

  if (!Number.isInteger(fields.ageRangeMin) || !Number.isInteger(fields.ageRangeMax)) {
    throw new TypeError(`${location} must contain "ageRangeMin" and "ageRangeMax" whole numbers`)
  }

  return {
    ageRangeMax: fields.ageRangeMax as number,
    ageRangeMin: fields.ageRangeMin as number,
    description: fields.description,
    gender: fields.gender,
    label: fields.label,
  }
}

/**
 * Fetch the hub's audiences indexed by label, used to detect whether an imported
 * audience already exists. Audience ids are not stable across hubs, so the label
 * is the match key. When two audiences share a label the first one wins.
 */
export async function fetchExistingAudiencesByLabel(token: string, hubId: string): Promise<Map<string, Audience>> {
  const audiences = await fetchAllAudiences(token, hubId)

  const byLabel = new Map<string, Audience>()
  for (const audience of audiences) {
    if (!byLabel.has(audience.label)) {
      byLabel.set(audience.label, audience)
    }
  }

  return byLabel
}

export type ImportContext = {
  dryRun: boolean
  existingByLabel: Map<string, Audience>
  hubId: string
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single audience, matching by label. When an audience with the same
 * label already exists it is updated in place; otherwise it is created. When
 * `dryRun` is set the outcome is computed without calling the API.
 */
export async function importAudience(context: ImportContext, audience: ImportAudience): Promise<AudienceImportResult> {
  const {dryRun, existingByLabel, hubId, token} = context

  const existing = existingByLabel.get(audience.label)

  try {
    if (existing) {
      if (dryRun) {
        return {action: 'updated', id: existing.id, label: audience.label}
      }

      const updated = await updateAudience(token, {
        ageRangeMax: audience.ageRangeMax,
        ageRangeMin: audience.ageRangeMin,
        description: audience.description,
        gender: audience.gender,
        id: existing.id,
        label: audience.label,
      })

      return {action: 'updated', id: updated.id, label: audience.label}
    }

    if (dryRun) {
      return {action: 'created', label: audience.label}
    }

    const created = await createAudience(token, {
      ageRangeMax: audience.ageRangeMax,
      ageRangeMin: audience.ageRangeMin,
      cmsHubId: hubId,
      description: audience.description,
      gender: audience.gender,
      label: audience.label,
    })

    return {action: 'created', id: created.id, label: audience.label}
  } catch (error) {
    return {
      action: 'failed',
      error: error instanceof Error ? error.message : String(error),
      ...(existing && {id: existing.id}),
      label: audience.label,
    }
  }
}
