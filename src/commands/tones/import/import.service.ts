import type {ImportAction, ImportActionCounts} from '../../../types/import.js'
import type {Tone} from '../../../types/tones.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {
  createContentGenerationTone,
  fetchAllContentGenerationTones,
  updateContentGenerationTone,
} from '../tones.service.js'

export type ImportTone = {
  description: string
  label: string
}

export type SkipReason = 'duplicate-existing' | 'duplicate-import' | 'exists'

export type ImportResult = {
  action: ImportAction
  error?: string
  reason?: SkipReason
  tone: ImportTone
}

export type ImportSummary = ImportActionCounts & {
  dryRun: boolean
  results: ImportResult[]
  total: number
}

/**
 * Parse the contents of an import file into tone objects. The file may be either
 * a JSON array of tone objects or newline-delimited JSON (`.jsonl`) with one
 * tone object per line. Each tone must contain string `label` and `description`
 * properties. Any `id` property is ignored: tones are matched by `label` on
 * import because ids are not stable across hubs.
 */
export function parseTones(contents: string): ImportTone[] {
  return parseImportFile(contents, toTone, {arrayTypeError: 'File must contain a JSON array of tones'})
}

/**
 * Validate a parsed value as a tone object and normalise it into an
 * `ImportTone`. `location` describes where the value came from (e.g. a line or
 * array index) and is used in error messages.
 */
function toTone(parsed: unknown, location: string): ImportTone {
  const data = parsed as {description?: unknown; label?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string') {
    throw new TypeError(`${location} must contain "label" and "description" string properties`)
  }

  return {description: data.description, label: data.label}
}

/**
 * Find the labels that appear more than once in a list of tones. Duplicated
 * labels are ambiguous — we cannot tell which tone to match against — so tones
 * carrying them are ignored on import rather than created or updated.
 */
export function findDuplicateLabels(tones: ImportTone[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const {label} of tones) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

export type ExistingTones = {
  /** Labels that map to exactly one existing tone, keyed by label. */
  byLabel: Map<string, Tone>
  /** Labels shared by more than one existing tone, which are ignored on import. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's existing tones, split into those with a unique label and the
 * set of labels shared by more than one tone. Tones are matched by label rather
 * than id because ids are not stable across hubs. A label used by more than one
 * existing tone is ambiguous, so imported tones with that label are ignored
 * rather than updating an arbitrary match.
 */
export async function fetchExistingTones(token: string, hubId: string): Promise<ExistingTones> {
  const tones = await fetchAllContentGenerationTones(token, hubId)

  const counts = new Map<string, number>()
  for (const tone of tones) {
    counts.set(tone.label, (counts.get(tone.label) ?? 0) + 1)
  }

  const byLabel = new Map<string, Tone>()
  const duplicateLabels = new Set<string>()
  for (const tone of tones) {
    if ((counts.get(tone.label) ?? 0) > 1) {
      duplicateLabels.add(tone.label)
    } else {
      byLabel.set(tone.label, tone)
    }
  }

  return {byLabel, duplicateLabels}
}

export type ImportContext = {
  dryRun: boolean
  duplicateExistingLabels: Set<string>
  duplicateImportLabels: Set<string>
  existingByLabel: Map<string, Tone>
  hubId: string
  replace: boolean
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single tone, matching it against the existing tones by label. A tone
 * is ignored when its label appears more than once in the import data or in the
 * hub's existing tones, because the match is ambiguous. Otherwise, when a tone
 * with the same label exists it is updated (only when `replace` is set,
 * otherwise it is skipped); when none exists it is created. When `dryRun` is set
 * the outcome is computed without calling the API.
 */
export async function importTone(context: ImportContext, tone: ImportTone): Promise<ImportResult> {
  const {dryRun, duplicateExistingLabels, duplicateImportLabels, existingByLabel, hubId, replace, token} = context

  if (duplicateImportLabels.has(tone.label)) {
    return {action: 'skipped', reason: 'duplicate-import', tone}
  }

  if (duplicateExistingLabels.has(tone.label)) {
    return {action: 'skipped', reason: 'duplicate-existing', tone}
  }

  const existing = existingByLabel.get(tone.label)

  if (existing && !replace) {
    return {action: 'skipped', reason: 'exists', tone}
  }

  try {
    if (existing) {
      if (dryRun) {
        return {action: 'updated', tone}
      }

      await updateContentGenerationTone(token, {
        description: tone.description,
        id: existing.id,
        label: tone.label,
      })
      return {action: 'updated', tone}
    }

    if (dryRun) {
      return {action: 'created', tone}
    }

    await createContentGenerationTone(token, {
      cmsHubId: hubId,
      description: tone.description,
      label: tone.label,
    })
    return {action: 'created', tone}
  } catch (error) {
    return {action: 'failed', error: error instanceof Error ? error.message : String(error), tone}
  }
}
