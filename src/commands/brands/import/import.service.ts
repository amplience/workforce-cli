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
  toneLabel?: string
}

export type BrandImportAction = 'created' | 'failed' | 'skipped' | 'updated'

export type SkipReason = 'duplicate-existing' | 'duplicate-import'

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
 * and is used in error messages. The tone is captured by label and description
 * (not id) so it can be matched or recreated on the target hub.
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

/** Fetch the hub's tones of voice indexed by label, for dependency resolution. */
export async function fetchExistingTonesByLabel(token: string, hubId: string): Promise<Map<string, Tone>> {
  const tones = await fetchTones(token, hubId)

  const byLabel = new Map<string, Tone>()
  for (const tone of tones) {
    if (!byLabel.has(tone.label)) {
      byLabel.set(tone.label, tone)
    }
  }

  return byLabel
}

export type ImportContext = {
  createdToneLabels: Set<string>
  dryRun: boolean
  duplicateExistingLabels: Set<string>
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
 * is set and the imported description differs, updated in place (recorded in
 * `updatedToneLabels`). When the tone is missing and `withDependencies` is set,
 * it is created (recorded in `createdToneLabels`). Dry runs note the outcome
 * without calling the API. Returns `undefined` when no tone can be resolved, in
 * which case the brand is imported without a tone.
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
 * Update an existing tone when the imported brand carries a different
 * description. The brand is skipped when it has no tone description (there is
 * nothing to update towards) or when the description already matches, so tones
 * are only touched when they have genuinely changed.
 */
async function updateExistingTone(context: ImportContext, brand: ImportBrand, existing: Tone): Promise<void> {
  if (brand.toneDescription === undefined || brand.toneDescription === existing.description) {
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
 * because the match is ambiguous. Otherwise, when a brand with the same label
 * already exists it is updated in place; otherwise it is created. The referenced
 * tone is resolved (and created when `--with-dependencies` is set) before the
 * brand is written. When `dryRun` is set the outcome is computed without calling
 * the API.
 */
export async function importBrand(context: ImportContext, brand: ImportBrand): Promise<BrandImportResult> {
  const {dryRun, duplicateExistingLabels, duplicateImportLabels, existingByLabel, hubId, token} = context

  if (duplicateImportLabels.has(brand.label)) {
    return {action: 'skipped', label: brand.label, reason: 'duplicate-import'}
  }

  if (duplicateExistingLabels.has(brand.label)) {
    return {action: 'skipped', label: brand.label, reason: 'duplicate-existing'}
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
