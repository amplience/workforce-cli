/**
 * The tone of voice a brand may reference. `description` is included so an
 * exported brand carries enough of its tone to recreate it on another hub
 * (used by `brands import --with-dependencies`).
 */
export type BrandTone = {
  description?: string
  id: string
  label: string
}

/** A brand value (a named characteristic with a description). */
export type BrandValue = {
  description: string
  label: string
}

/** A brand rule substitution: replace `term` with `substitute`. */
export type BrandRuleSubstitution = {
  substitute: string
  term: string
}

/**
 * All top-level properties of the GraphQL `ContentGenerationBrandVoice` type,
 * except the paginated list fields (`contentGenerationExamples` and
 * `contentGenerationExampleFolders`), which are excluded. The object-typed
 * `tone` reference is represented by its identifying fields.
 */
export type Brand = {
  brandName: null | string
  brandRuleExclusions: string[]
  brandRuleSubstitutions: BrandRuleSubstitution[]
  brandValues: BrandValue[]
  id: string
  label: string
  locale: string
  tone: BrandTone | null
}
