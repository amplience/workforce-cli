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

export type ImportResult = {
  action: ImportAction
  error?: string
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
 * Fetch the hub's existing tones indexed by label, used to detect whether an
 * imported tone already exists. Tones are matched by label rather than id
 * because ids are not stable across hubs. When two tones share a label the first
 * one wins.
 */
export async function fetchExistingTonesByLabel(token: string, hubId: string): Promise<Map<string, Tone>> {
  const tones = await fetchAllContentGenerationTones(token, hubId)

  const byLabel = new Map<string, Tone>()
  for (const tone of tones) {
    if (!byLabel.has(tone.label)) {
      byLabel.set(tone.label, tone)
    }
  }

  return byLabel
}

export type ImportContext = {
  dryRun: boolean
  existingByLabel: Map<string, Tone>
  hubId: string
  replace: boolean
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single tone, matching it against the existing tones by label. When a
 * tone with the same label exists it is updated (only when `replace` is set,
 * otherwise it is skipped); when none exists it is created. When `dryRun` is set
 * the outcome is computed without calling the API.
 */
export async function importTone(context: ImportContext, tone: ImportTone): Promise<ImportResult> {
  const {dryRun, existingByLabel, hubId, replace, token} = context

  const existing = existingByLabel.get(tone.label)

  if (existing && !replace) {
    return {action: 'skipped', tone}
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
