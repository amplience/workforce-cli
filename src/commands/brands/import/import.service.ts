import type {Brand, BrandRuleSubstitution, BrandValue} from '../../../types/brands.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {createBrand, fetchBrands, parseBrandFile, updateBrand} from '../brands.service.js'
import {createTone, fetchTones, Tone, updateTone} from '../tones.service.js'

export type ImportBrand = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  label: string
  locale: string
  toneDescription?: string
  toneId?: string
  toneLabel?: string
}

export type BrandImportAction = 'created' | 'failed' | 'skipped' | 'updated'

export type SkipReason = 'duplicate-existing' | 'duplicate-import' | 'tone-duplicate-existing' | 'tone-duplicate-import'

export type BrandImportResult = {
  action: BrandImportAction
  error?: string
  id?: string
  label: string
  reason?: SkipReason
}

/**
 * Parse the contents of an import file into brand objects. The file may be
 * either a JSON array of brands or newline-delimited JSON (`.jsonl`) with one
 * brand per line, as produced by `brands export`.
 */
export function parseBrands(contents: string): ImportBrand[] {
  return parseImportFile(contents, toImportBrand, {
    arrayTypeError: 'File must contain a JSON array of brands',
  })
}

/**
 * Validate a parsed value as a brand and normalise it into an `ImportBrand`.
 * `location` describes where the value came from (e.g. a line or array index)
 * and is used in error messages. The tone is captured by label, description and
 * id so it can be matched or recreated on the target hub, and so ambiguous tone
 * references (a label shared by more than one tone id) can be detected.
 */
function toImportBrand(parsed: unknown, location: string): ImportBrand {
  const fields = parseBrandFile(parsed)

  if (fields.label === undefined || fields.locale === undefined) {
    throw new TypeError(`${location} must contain "label" and "locale" string properties`)
  }

  return {
    brandName: fields.brandName,
    brandRuleExclusions: fields.brandRuleExclusions ?? [],
    brandRuleSubstitutions: fields.brandRuleSubstitutions ?? [],
    brandValues: fields.brandValues ?? [],
    label: fields.label,
    locale: fields.locale,
    toneDescription: fields.toneDescription,
    toneId: fields.toneId,
    toneLabel: fields.toneLabel,
  }
}

/**
 * Find the labels that appear more than once in a list of brands. Duplicated
 * labels are ambiguous — we cannot tell which brand to match against — so brands
 * carrying them are ignored on import rather than created or updated.
 */
export function findDuplicateLabels(brands: ImportBrand[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const {label} of brands) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

/**
 * Find the tone labels that are ambiguous in the import data. Multiple brands
 * may reference the same tone, so a label repeated with the *same* id is fine.
 * A label that appears with more than one distinct tone id refers to two
 * different tones, so we cannot tell which one to use and brands referencing it
 * are skipped.
 */
export function findAmbiguousToneLabels(brands: ImportBrand[]): Set<string> {
  const idsByLabel = new Map<string, Set<string>>()

  for (const {toneId, toneLabel} of brands) {
    if (toneLabel === undefined) {
      continue
    }

    const ids = idsByLabel.get(toneLabel) ?? new Set<string>()
    ids.add(toneId ?? '')
    idsByLabel.set(toneLabel, ids)
  }

  const ambiguous = new Set<string>()
  for (const [label, ids] of idsByLabel) {
    if (ids.size > 1) {
      ambiguous.add(label)
    }
  }

  return ambiguous
}

export type ExistingBrands = {
  /** Labels that map to exactly one existing brand, keyed by label. */
  byLabel: Map<string, Brand>
  /** Labels shared by more than one existing brand, which are ignored on import. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's brands, split into those with a unique label and the set of
 * labels shared by more than one brand. Brand ids are not stable across hubs, so
 * the label is the match key. A label used by more than one existing brand is
 * ambiguous, so imported brands with that label are ignored rather than updating
 * an arbitrary match.
 */
export async function fetchExistingBrands(token: string, hubId: string): Promise<ExistingBrands> {
  const brands = await fetchBrands(token, hubId)

  const counts = new Map<string, number>()
  for (const brand of brands) {
    counts.set(brand.label, (counts.get(brand.label) ?? 0) + 1)
  }

  const byLabel = new Map<string, Brand>()
  const duplicateLabels = new Set<string>()
  for (const brand of brands) {
    if ((counts.get(brand.label) ?? 0) > 1) {
      duplicateLabels.add(brand.label)
    } else {
      byLabel.set(brand.label, brand)
    }
  }

  return {byLabel, duplicateLabels}
}

export type ExistingTones = {
  /** Labels that map to exactly one existing tone, keyed by label. */
  byLabel: Map<string, Tone>
  /** Labels shared by more than one existing tone, which are ambiguous to match. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's tones of voice, split into those with a unique label and the
 * set of labels shared by more than one tone. Tones are matched by label, so a
 * label used by more than one existing tone is ambiguous and brands referencing
 * it are skipped rather than updating or linking an arbitrary match.
 */
export async function fetchExistingTones(token: string, hubId: string): Promise<ExistingTones> {
  const tones = await fetchTones(token, hubId)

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
  ambiguousImportToneLabels: Set<string>
  createdToneLabels: Set<string>
  dryRun: boolean
  duplicateExistingLabels: Set<string>
  duplicateExistingToneLabels: Set<string>
  duplicateImportLabels: Set<string>
  existingByLabel: Map<string, Brand>
  hubId: string
  token: string
  tonesByLabel: Map<string, Tone>
  updatedToneLabels: Set<string>
  withDependencies: boolean
}

export function createImportContext(
  options: Omit<ImportContext, 'createdToneLabels' | 'updatedToneLabels'>,
): ImportContext {
  return {...options, createdToneLabels: new Set(), updatedToneLabels: new Set()}
}

/**
 * Resolve the tone id to assign to a brand. When the brand references a tone by
 * label, an existing tone with that label is used — and, when `withDependencies`
 * is set, updated in place (recorded in `updatedToneLabels`). When the tone is
 * missing and `withDependencies` is set, it is created (recorded in
 * `createdToneLabels`). Dry runs note the outcome without calling the API.
 * Returns `undefined` when no tone can be resolved, in which case the brand is
 * imported without a tone.
 */
async function resolveToneId(context: ImportContext, brand: ImportBrand): Promise<string | undefined> {
  if (brand.toneLabel === undefined) {
    return undefined
  }

  const existing = context.tonesByLabel.get(brand.toneLabel)
  if (existing) {
    if (context.withDependencies) {
      await updateExistingTone(context, brand, existing)
    }

    return existing.id
  }

  if (!context.withDependencies) {
    return undefined
  }

  if (context.dryRun) {
    context.createdToneLabels.add(brand.toneLabel)
    return undefined
  }

  const created = await createTone(context.token, {
    cmsHubId: context.hubId,
    description: brand.toneDescription ?? '',
    label: brand.toneLabel,
  })

  context.tonesByLabel.set(created.label, created)
  context.createdToneLabels.add(created.label)

  return created.id
}

/**
 * Update an existing tone to match the imported brand's tone description. The
 * update is skipped when the brand carries no tone description (so an existing
 * description is never blanked) or when this tone has already been updated in
 * this run (several brands may reference the same tone).
 */
async function updateExistingTone(context: ImportContext, brand: ImportBrand, existing: Tone): Promise<void> {
  if (brand.toneDescription === undefined || context.updatedToneLabels.has(existing.label)) {
    return
  }

  if (context.dryRun) {
    context.updatedToneLabels.add(existing.label)
    return
  }

  const updated = await updateTone(context.token, {
    description: brand.toneDescription,
    id: existing.id,
    label: existing.label,
  })

  context.tonesByLabel.set(updated.label, updated)
  context.updatedToneLabels.add(updated.label)
}

/**
 * Import a single brand, matching by label. A brand is ignored when its label
 * appears more than once in the import data or in the hub's existing brands,
 * because the match is ambiguous. When `--with-dependencies` is set it is also
 * ignored when it references a tone whose label is ambiguous (shared by more
 * than one tone id in the import data, or by more than one existing tone on the
 * hub); without that flag the tone is ignored, so an ambiguous tone does not
 * block the brand. Otherwise, when a brand with the same label already exists it
 * is updated in place; otherwise it is created. The referenced tone is resolved
 * (and created or updated when `--with-dependencies` is set) before the brand is
 * written. When `dryRun` is set the outcome is computed without calling the API.
 */
export async function importBrand(context: ImportContext, brand: ImportBrand): Promise<BrandImportResult> {
  const {
    ambiguousImportToneLabels,
    dryRun,
    duplicateExistingLabels,
    duplicateExistingToneLabels,
    duplicateImportLabels,
    existingByLabel,
    hubId,
    token,
    withDependencies,
  } = context

  if (duplicateImportLabels.has(brand.label)) {
    return {action: 'skipped', label: brand.label, reason: 'duplicate-import'}
  }

  if (duplicateExistingLabels.has(brand.label)) {
    return {action: 'skipped', label: brand.label, reason: 'duplicate-existing'}
  }

  // An ambiguous tone only blocks the brand when --with-dependencies is set;
  // otherwise the tone is ignored and the brand is imported without one.
  if (withDependencies && brand.toneLabel !== undefined) {
    if (ambiguousImportToneLabels.has(brand.toneLabel)) {
      return {action: 'skipped', label: brand.label, reason: 'tone-duplicate-import'}
    }

    if (duplicateExistingToneLabels.has(brand.toneLabel)) {
      return {action: 'skipped', label: brand.label, reason: 'tone-duplicate-existing'}
    }
  }

  const existing = existingByLabel.get(brand.label)

  try {
    const tone = await resolveToneId(context, brand)

    if (existing) {
      if (dryRun) {
        return {action: 'updated', id: existing.id, label: brand.label}
      }

      const updated = await updateBrand(token, {
        brandName: brand.brandName,
        brandRuleExclusions: brand.brandRuleExclusions,
        brandRuleSubstitutions: brand.brandRuleSubstitutions,
        brandValues: brand.brandValues,
        id: existing.id,
        label: brand.label,
        locale: brand.locale,
        tone,
      })

      return {action: 'updated', id: updated.id, label: brand.label}
    }

    if (dryRun) {
      return {action: 'created', label: brand.label}
    }

    const created = await createBrand(token, {
      brandName: brand.brandName,
      brandRuleExclusions: brand.brandRuleExclusions,
      brandRuleSubstitutions: brand.brandRuleSubstitutions,
      brandValues: brand.brandValues,
      cmsHubId: hubId,
      label: brand.label,
      locale: brand.locale,
      tone,
    })

    return {action: 'created', id: created.id, label: brand.label}
  } catch (error) {
    return {
      action: 'failed',
      error: error instanceof Error ? error.message : String(error),
      ...(existing && {id: existing.id}),
      label: brand.label,
    }
  }
}
