import type {ImportResult} from '../../../types/import.js'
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

export type TonePlan = {
  action: 'create' | 'skip' | 'update'
  existing?: Tone
  tone: ImportTone
}

export function parseTones(contents: string): ImportTone[] {
  return parseImportFile(contents, toTone, {arrayTypeError: 'File must contain a JSON array of tones'})
}

function toTone(parsed: unknown, location: string): ImportTone {
  const data = parsed as {description?: unknown; label?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string') {
    throw new TypeError(`${location} must contain "label" and "description" string properties`)
  }

  return {description: data.description, label: data.label}
}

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

export function planToneImport(
  tones: ImportTone[],
  existingByLabel: Map<string, Tone>,
  options: {replace: boolean},
): TonePlan[] {
  return tones.map((tone) => {
    const existing = existingByLabel.get(tone.label)

    if (existing !== undefined) {
      return options.replace ? {action: 'update', existing, tone} : {action: 'skip', existing, tone}
    }

    return {action: 'create', tone}
  })
}

export function planCounts(plans: TonePlan[]): {create: number; skip: number; update: number} {
  let create = 0
  let skip = 0
  let update = 0
  for (const plan of plans) {
    if (plan.action === 'create') create++
    else if (plan.action === 'update') update++
    else skip++
  }

  return {create, skip, update}
}

export function toPlannedResult(plan: TonePlan): ImportResult {
  const {label} = plan.tone
  switch (plan.action) {
    case 'create': {
      return {action: 'created', label}
    }

    case 'update': {
      return {action: 'updated', label}
    }

    default: {
      return {action: 'skipped', label}
    }
  }
}

export async function applyTonePlan(token: string, hubId: string, plan: TonePlan): Promise<ImportResult> {
  const {existing, tone} = plan

  if (plan.action === 'skip') {
    return {action: 'skipped', label: tone.label}
  }

  try {
    if (plan.action === 'update' && existing !== undefined) {
      await updateContentGenerationTone(token, {
        description: tone.description,
        id: existing.id,
        label: tone.label,
      })
      return {action: 'updated', label: tone.label}
    }

    await createContentGenerationTone(token, {
      cmsHubId: hubId,
      description: tone.description,
      label: tone.label,
    })
    return {action: 'created', label: tone.label}
  } catch (error) {
    return {action: 'failed', error: error instanceof Error ? error.message : String(error), label: tone.label}
  }
}
