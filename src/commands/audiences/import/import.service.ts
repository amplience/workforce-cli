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

export type AudienceImportAction = 'created' | 'failed' | 'skipped' | 'updated'

export type SkipReason = 'duplicate-existing' | 'duplicate-import'

export type AudienceImportResult = {
  action: AudienceImportAction
  error?: string
  id?: string
  label: string
  reason?: SkipReason
}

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
 * Find the labels that appear more than once in a list of audiences. Duplicated
 * labels are ambiguous — we cannot tell which audience to match against — so
 * audiences carrying them are ignored on import rather than created or updated.
 */
export function findDuplicateLabels(audiences: ImportAudience[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const {label} of audiences) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

export type ExistingAudiences = {
  /** Labels that map to exactly one existing audience, keyed by label. */
  byLabel: Map<string, Audience>
  /** Labels shared by more than one existing audience, which are ignored on import. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's audiences, split into those with a unique label and the set of
 * labels shared by more than one audience. Audience ids are not stable across
 * hubs, so the label is the match key. A label used by more than one existing
 * audience is ambiguous, so imported audiences with that label are ignored
 * rather than updating an arbitrary match.
 */
export async function fetchExistingAudiences(token: string, hubId: string): Promise<ExistingAudiences> {
  const audiences = await fetchAllAudiences(token, hubId)

  const counts = new Map<string, number>()
  for (const audience of audiences) {
    counts.set(audience.label, (counts.get(audience.label) ?? 0) + 1)
  }

  const byLabel = new Map<string, Audience>()
  const duplicateLabels = new Set<string>()
  for (const audience of audiences) {
    if ((counts.get(audience.label) ?? 0) > 1) {
      duplicateLabels.add(audience.label)
    } else {
      byLabel.set(audience.label, audience)
    }
  }

  return {byLabel, duplicateLabels}
}

export type ImportContext = {
  dryRun: boolean
  duplicateExistingLabels: Set<string>
  duplicateImportLabels: Set<string>
  existingByLabel: Map<string, Audience>
  hubId: string
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single audience, matching it against the existing audiences by label.
 * An audience is ignored when its label appears more than once in the import
 * data or in the hub's existing audiences, because the match is ambiguous.
 * Otherwise, when an audience with the same label exists it is updated;
 * when none exists it is created. When `dryRun` is set the outcome is computed
 * without calling the API.
 */
export async function importAudience(context: ImportContext, audience: ImportAudience): Promise<AudienceImportResult> {
  const {dryRun, duplicateExistingLabels, duplicateImportLabels, existingByLabel, hubId, token} = context

  if (duplicateImportLabels.has(audience.label)) {
    return {action: 'skipped', label: audience.label, reason: 'duplicate-import'}
  }

  if (duplicateExistingLabels.has(audience.label)) {
    return {action: 'skipped', label: audience.label, reason: 'duplicate-existing'}
  }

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
