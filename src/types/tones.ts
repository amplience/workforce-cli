/** Cursor-based page metadata returned by paginated Amplience connections. */
export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

/**
 * All top-level properties of the GraphQL `ContentGenerationTone` type. A tone
 * of voice has no paginated list properties, so every property is included.
 */
export type Tone = {
  description: string
  id: string
  label: string
}

/** A page of tones of voice along with the cursors needed to navigate. */
export type TonesPage = {
  pageInfo: PageInfo
  tones: Tone[]
}

/** Cursor-based pagination arguments for listing tones of voice. */
export type TonesPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}
