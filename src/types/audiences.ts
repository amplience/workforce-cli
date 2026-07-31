/**
 * All top-level properties of the GraphQL `ContentGenerationAudience` type.
 * Every property is a scalar — the type has no object references or paginated
 * list fields — so all of them are included.
 */
export type Audience = {
  ageRangeMax: number
  ageRangeMin: number
  description: null | string
  gender: string
  id: string
  label: string
}

/** Cursor-based page metadata returned by paginated Amplience connections. */
export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

/** A page of audiences along with the cursors needed to navigate. */
export type AudiencesPage = {
  audiences: Audience[]
  pageInfo: PageInfo
}

/** Cursor-based pagination arguments for listing audiences. */
export type AudiencesPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}
