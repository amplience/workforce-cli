import type {Audience, AudiencesPage, AudiencesPagination, PageInfo} from '../../types/audiences.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the
 * `ContentGenerationAudience` type. Shared by the operations that return an
 * audience so their output shape is consistent.
 */
export const AUDIENCE_FIELDS = `id
      label
      ageRangeMin
      ageRangeMax
      gender
      description`

const LIST_AUDIENCES_QUERY = `query ListContentGenerationAudiences(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationAudiences( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { ${AUDIENCE_FIELDS} } }
      }
    }
  }
}`

type ListAudiencesResponse = {
  node?: {
    contentGenerationAudiences?: {
      edges?: Array<{node?: Audience}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of audiences for the given hub from the Amplience GraphQL API.
 * The returned page exposes the audiences along with the cursors needed to
 * navigate to the next or previous page.
 */
export async function fetchAudiences(
  token: string,
  hubId: string,
  pagination: AudiencesPagination = {},
): Promise<AudiencesPage> {
  const data = await graphqlRequest<ListAudiencesResponse>(token, LIST_AUDIENCES_QUERY, 'fetch audiences', {
    after: pagination.after ?? null,
    before: pagination.before ?? null,
    first: pagination.first ?? null,
    hubId,
    last: pagination.last ?? null,
  })

  const connection = data.node?.contentGenerationAudiences

  const audiences = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {audiences, pageInfo}
}

/** Return the value when it is a string, otherwise `undefined`. */
const asString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

/** Return the value when it is a number, otherwise `undefined`. */
const asNumber = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined)

/**
 * The set of fields that can be read from an audience JSON file (as produced by
 * `audiences list --json` or `audiences export`). All fields are optional here;
 * each caller enforces which ones are required for its operation.
 */
export type ParsedAudienceFile = {
  ageRangeMax?: number
  ageRangeMin?: number
  description?: string
  gender?: string
  id?: string
  label?: string
}

/** Extract the audience fields from a value parsed out of an audience JSON file. */
export function parseAudienceFile(parsed: unknown): ParsedAudienceFile {
  const data = parsed as {
    ageRangeMax?: unknown
    ageRangeMin?: unknown
    description?: unknown
    gender?: unknown
    id?: unknown
    label?: unknown
  }

  return {
    ageRangeMax: asNumber(data?.ageRangeMax),
    ageRangeMin: asNumber(data?.ageRangeMin),
    description: asString(data?.description),
    gender: asString(data?.gender),
    id: asString(data?.id),
    label: asString(data?.label),
  }
}

export type CreateAudienceInput = {
  ageRangeMax: number
  ageRangeMin: number
  cmsHubId: string
  description?: string
  gender: string
  label: string
}

type CreateAudienceResponse = {
  createContentGenerationAudience?: Audience
}

const CREATE_AUDIENCE_MUTATION = `mutation CreateContentGenerationAudience($input: CreateContentGenerationAudienceInput!) {
  createContentGenerationAudience(input: $input) {
    ${AUDIENCE_FIELDS}
  }
}`

/**
 * Create an audience via the Amplience GraphQL API. `label`, `ageRangeMin`,
 * `ageRangeMax`, `gender` and `cmsHubId` are required; `description` is optional
 * and only included when present. Returns the created audience.
 */
export async function createAudience(token: string, input: CreateAudienceInput): Promise<Audience> {
  const mutationInput: Record<string, unknown> = {
    ageRangeMax: input.ageRangeMax,
    ageRangeMin: input.ageRangeMin,
    cmsHubId: input.cmsHubId,
    gender: input.gender,
    label: input.label,
  }

  if (input.description !== undefined) {
    mutationInput.description = input.description
  }

  const data = await graphqlRequest<CreateAudienceResponse>(token, CREATE_AUDIENCE_MUTATION, 'create audience', {
    input: mutationInput,
  })

  return data.createContentGenerationAudience as Audience
}

/**
 * Fetch every audience for the given hub by paginating forward through all
 * pages. Used when an operation needs the full list (e.g. matching an audience
 * by id or label), since the API has no "get audience by id" query.
 */
export async function fetchAllAudiences(token: string, hubId: string): Promise<Audience[]> {
  const all: Audience[] = []

  let after: string | undefined

  // Keep requesting pages until the API reports that no further pages remain.
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchAudiences(token, hubId, {after, first: 50})

    all.push(...page.audiences)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return all
}

export type UpdateAudienceInput = {
  ageRangeMax: number
  ageRangeMin: number
  description?: string
  gender: string
  id: string
  label: string
}

type UpdateAudienceResponse = {
  updateContentGenerationAudience?: Audience
}

const UPDATE_AUDIENCE_MUTATION = `mutation UpdateContentGenerationAudience($input: UpdateContentGenerationAudienceInput!) {
  updateContentGenerationAudience(input: $input) {
    ${AUDIENCE_FIELDS}
  }
}`

/**
 * Update an audience via the Amplience GraphQL API. The API requires the full
 * set of fields (`id`, `label`, `ageRangeMin`, `ageRangeMax`, `gender`), so
 * callers must merge any overrides onto the existing audience before calling
 * this. `description` is optional and only included when present.
 */
export async function updateAudience(token: string, input: UpdateAudienceInput): Promise<Audience> {
  const mutationInput: Record<string, unknown> = {
    ageRangeMax: input.ageRangeMax,
    ageRangeMin: input.ageRangeMin,
    gender: input.gender,
    id: input.id,
    label: input.label,
  }

  if (input.description !== undefined) {
    mutationInput.description = input.description
  }

  const data = await graphqlRequest<UpdateAudienceResponse>(token, UPDATE_AUDIENCE_MUTATION, 'update audience', {
    input: mutationInput,
  })

  return data.updateContentGenerationAudience as Audience
}
