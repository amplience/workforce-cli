import type {Brand, BrandRuleSubstitution, BrandValue} from '../../../types/brands.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** A brand as read from an exported dependency file. Its tone id is remapped before use. */
export type BrandImportItem = {
  brandName?: string
  brandRuleExclusions?: string[]
  brandRuleSubstitutions?: BrandRuleSubstitution[]
  brandValues?: BrandValue[]
  id?: string
  label: string
  locale: string
  tone?: null | {id: string}
}

export type BrandCreateInput = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  cmsHubId: string
  label: string
  locale: string
  tone?: string
}
export type BrandUpdateInput = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  id: string
  label: string
  locale: string
  tone?: string
}
export type BrandTransport = ImporterTransport<Brand, BrandCreateInput, BrandUpdateInput>

function toItem(parsed: unknown, location: string): BrandImportItem {
  const data = parsed as BrandImportItem
  if (typeof data?.label !== 'string' || typeof data?.locale !== 'string') {
    throw new TypeError(`${location} must contain "label" and "locale" string properties`)
  }

  return data
}

/** Importer for brand voices — matched by label. The default tone id is remapped before use. */
export function createBrandImporter(
  transport: BrandTransport,
  hubId: string,
  parse: (contents: string) => BrandImportItem[],
): ImporterDefinition<BrandImportItem, Brand, BrandCreateInput, BrandUpdateInput> {
  return {
    buildCreate: (item) => ({
      brandName: item.brandName,
      brandRuleExclusions: item.brandRuleExclusions ?? [],
      brandRuleSubstitutions: item.brandRuleSubstitutions ?? [],
      brandValues: item.brandValues ?? [],
      cmsHubId: hubId,
      label: item.label,
      locale: item.locale,
      tone: item.tone?.id,
    }),
    buildUpdate: (item, existing) => ({
      brandName: item.brandName,
      brandRuleExclusions: item.brandRuleExclusions ?? [],
      brandRuleSubstitutions: item.brandRuleSubstitutions ?? [],
      brandValues: item.brandValues ?? [],
      id: existing.id,
      label: item.label,
      locale: item.locale,
      tone: item.tone?.id,
    }),
    existingKey: (entity) => entity.label,
    kind: 'brand',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toBrandItem}
