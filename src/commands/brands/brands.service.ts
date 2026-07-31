import type {Brand, BrandRuleSubstitution, BrandValue} from '../../types/brands.js'

import {graphqlRequest} from '../../lib/graphql.js'

/** The locales accepted by the `ContentGenerationBrandVoiceLocale` enum. */
export const BRAND_LOCALES = ['en_US', 'en_GB', 'fr_FR', 'de_DE', 'es_ES', 'it_IT', 'pt_PT'] as const

export const BRAND_FIELDS = `id
      label
      brandName
      locale
      tone {
        id
        label
        description
      }
      brandValues {
        label
        description
      }
      brandRuleExclusions
      brandRuleSubstitutions {
        term
        substitute
      }`

const LIST_BRANDS_QUERY = `query ListContentGenerationBrandVoices($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationBrandVoices {
        edges {
          node {
            ${BRAND_FIELDS}
          }
        }
      }
    }
  }
}`

type ListBrandsResponse = {
  node?: {
    contentGenerationBrandVoices?: {
      edges?: Array<{node?: Brand}>
    }
  }
}

export async function fetchBrands(token: string, hubId: string): Promise<Brand[]> {
  const data = await graphqlRequest<ListBrandsResponse>(token, LIST_BRANDS_QUERY, 'fetch brands', {hubId})

  const edges = data.node?.contentGenerationBrandVoices?.edges ?? []

  return edges.flatMap((edge) => (edge.node ? [edge.node] : []))
}

/** Return the value when it is a string, otherwise `undefined`. */
const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** Return only the string members of an array, or `undefined` when not an array. */
const asStringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined

/** Extract the `{label, description}` brand values from an array, or `undefined`. */
const asBrandValues = (value: unknown): BrandValue[] | undefined => {
  if (!Array.isArray(value)) return undefined

  return value.flatMap((item) => {
    const data = item as {description?: unknown; label?: unknown}
    return typeof data?.label === 'string' && typeof data?.description === 'string'
      ? [{description: data.description, label: data.label}]
      : []
  })
}

/** Extract the `{term, substitute}` rule substitutions from an array, or `undefined`. */
const asBrandSubstitutions = (value: unknown): BrandRuleSubstitution[] | undefined => {
  if (!Array.isArray(value)) return undefined

  return value.flatMap((item) => {
    const data = item as {substitute?: unknown; term?: unknown}
    return typeof data?.term === 'string' && typeof data?.substitute === 'string'
      ? [{substitute: data.substitute, term: data.term}]
      : []
  })
}

/**
 * The set of fields that can be read from a brand JSON file (as produced by
 * `brands list --json` or `brands export`). All fields are optional here; each
 * caller enforces which ones are required for its operation. The referenced
 * tone is captured both by id (`toneId`, for same-hub use) and by label
 * (`toneLabel`, used by import to match or create the tone on the target hub).
 */
export type ParsedBrandFile = {
  brandName?: string
  brandRuleExclusions?: string[]
  brandRuleSubstitutions?: BrandRuleSubstitution[]
  brandValues?: BrandValue[]
  id?: string
  label?: string
  locale?: string
  toneDescription?: string
  toneId?: string
  toneLabel?: string
}

/** Extract the brand fields from a value parsed out of a brand JSON file. */
export function parseBrandFile(parsed: unknown): ParsedBrandFile {
  const data = parsed as {
    brandName?: unknown
    brandRuleExclusions?: unknown
    brandRuleSubstitutions?: unknown
    brandValues?: unknown
    id?: unknown
    label?: unknown
    locale?: unknown
    tone?: null | {description?: unknown; id?: unknown; label?: unknown}
  }

  return {
    brandName: asString(data?.brandName),
    brandRuleExclusions: asStringArray(data?.brandRuleExclusions),
    brandRuleSubstitutions: asBrandSubstitutions(data?.brandRuleSubstitutions),
    brandValues: asBrandValues(data?.brandValues),
    id: asString(data?.id),
    label: asString(data?.label),
    locale: asString(data?.locale),
    toneDescription: asString(data?.tone?.description),
    toneId: asString(data?.tone?.id),
    toneLabel: asString(data?.tone?.label),
  }
}

export type CreateBrandInput = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  cmsHubId: string
  label: string
  locale: string
  tone?: string
}

type CreateBrandResponse = {
  createContentGenerationBrandVoice?: Brand
}

const CREATE_BRAND_MUTATION = `mutation CreateContentGenerationBrandVoice($input: CreateContentGenerationBrandVoiceInput!) {
  createContentGenerationBrandVoice(input: $input) {
    ${BRAND_FIELDS}
  }
}`

/**
 * Create a brand via the Amplience GraphQL API. `label`, `locale`, `cmsHubId`
 * and the three list fields are required; `brandName` and `tone` (a tone id) are
 * optional and only included when present. Returns the created brand.
 */
export async function createBrand(token: string, input: CreateBrandInput): Promise<Brand> {
  const mutationInput: Record<string, unknown> = {
    brandRuleExclusions: input.brandRuleExclusions,
    brandRuleSubstitutions: input.brandRuleSubstitutions,
    brandValues: input.brandValues,
    cmsHubId: input.cmsHubId,
    label: input.label,
    locale: input.locale,
  }

  if (input.brandName !== undefined) {
    mutationInput.brandName = input.brandName
  }

  if (input.tone !== undefined) {
    mutationInput.tone = input.tone
  }

  const data = await graphqlRequest<CreateBrandResponse>(token, CREATE_BRAND_MUTATION, 'create brand', {
    input: mutationInput,
  })

  return data.createContentGenerationBrandVoice as Brand
}

export type UpdateBrandInput = {
  brandName?: string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  id: string
  label: string
  locale: string
  tone?: string
}

type UpdateBrandResponse = {
  updateContentGenerationBrandVoice?: Brand
}

const UPDATE_BRAND_MUTATION = `mutation UpdateContentGenerationBrandVoice($input: UpdateContentGenerationBrandVoiceInput!) {
  updateContentGenerationBrandVoice(input: $input) {
    ${BRAND_FIELDS}
  }
}`

/**
 * Update a brand via the Amplience GraphQL API. The API requires the full set of
 * fields (`id`, `label`, `locale` and the three list fields), so callers must
 * merge any overrides onto the existing brand before calling this. `brandName`
 * and `tone` (a tone id) are optional and only included when present.
 */
export async function updateBrand(token: string, input: UpdateBrandInput): Promise<Brand> {
  const mutationInput: Record<string, unknown> = {
    brandRuleExclusions: input.brandRuleExclusions,
    brandRuleSubstitutions: input.brandRuleSubstitutions,
    brandValues: input.brandValues,
    id: input.id,
    label: input.label,
    locale: input.locale,
  }

  if (input.brandName !== undefined) {
    mutationInput.brandName = input.brandName
  }

  if (input.tone !== undefined) {
    mutationInput.tone = input.tone
  }

  const data = await graphqlRequest<UpdateBrandResponse>(token, UPDATE_BRAND_MUTATION, 'update brand', {
    input: mutationInput,
  })

  return data.updateContentGenerationBrandVoice as Brand
}
