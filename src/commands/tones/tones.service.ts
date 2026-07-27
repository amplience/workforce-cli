import type {PageInfo, Tone, TonesPage, TonesPagination} from '../../types/tones.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the
 * `ContentGenerationTone` type. Shared by the list, get, create and update
 * operations so their output shape is consistent.
 */
export const TONE_FIELDS = `id
      label
      description`

const LIST_CONTENT_GENERATION_TONES_QUERY = `query GetContentGenerationTones(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationTones( first: $first last: $last before: $before after: $after ) {
        edges { node { ${TONE_FIELDS} } }
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
      }
    }
  }
}`

type ListContentGenerationTonesResponse = {
  node?: {
    contentGenerationTones?: {
      edges?: Array<{node?: Tone}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of tones of voice for the given hub from the Amplience GraphQL
 * API. The returned page exposes the tones along with the cursors needed to
 * navigate to the next or previous page.
 */
export async function fetchContentGenerationTones(
  token: string,
  hubId: string,
  pagination: TonesPagination = {},
): Promise<TonesPage> {
  const data = await graphqlRequest<ListContentGenerationTonesResponse>(
    token,
    LIST_CONTENT_GENERATION_TONES_QUERY,
    'fetch tones',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
      first: pagination.first ?? null,
      hubId,
      last: pagination.last ?? null,
    },
  )

  const connection = data.node?.contentGenerationTones

  const tones = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, tones}
}

const EXPORT_PAGE_SIZE = 50

/**
 * Fetch every tone of voice for the given hub by paginating through the
 * Amplience GraphQL API until there are no further pages.
 */
export async function fetchAllContentGenerationTones(token: string, hubId: string): Promise<Tone[]> {
  const tones: Tone[] = []

  let after: string | undefined

  // Keep requesting pages until the API reports that no further pages remain.
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchContentGenerationTones(token, hubId, {after, first: EXPORT_PAGE_SIZE})

    tones.push(...page.tones)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return tones
}

export type CreateToneInput = {
  cmsHubId: string
  description: string
  label: string
}

type CreateContentGenerationToneResponse = {
  createContentGenerationTone?: Tone
}

const CREATE_CONTENT_GENERATION_TONE_MUTATION = `mutation CreateContentGenerationTone($input: CreateContentGenerationToneInput!) {
  createContentGenerationTone(input: $input) {
    ${TONE_FIELDS}
  }
}`

/**
 * Create a tone of voice via the Amplience GraphQL API. `label`, `description`
 * and `cmsHubId` are all required. Returns the created tone.
 */
export async function createContentGenerationTone(token: string, input: CreateToneInput): Promise<Tone> {
  const data = await graphqlRequest<CreateContentGenerationToneResponse>(
    token,
    CREATE_CONTENT_GENERATION_TONE_MUTATION,
    'create tone',
    {input: {cmsHubId: input.cmsHubId, description: input.description, label: input.label}},
  )

  return data.createContentGenerationTone as Tone
}

export type UpdateToneInput = {
  description?: string
  id: string
  label?: string
}

type UpdateContentGenerationToneResponse = {
  updateContentGenerationTone?: Tone
}

const UPDATE_CONTENT_GENERATION_TONE_MUTATION = `mutation UpdateContentGenerationTone($input: UpdateContentGenerationToneInput!) {
  updateContentGenerationTone(input: $input) {
    ${TONE_FIELDS}
  }
}`

/**
 * Update a tone of voice via the Amplience GraphQL API. Only the `id` is
 * required; `label` and `description` are optional and only the properties
 * present on `input` are included in the mutation input. Returns the updated
 * tone.
 */
export async function updateContentGenerationTone(token: string, input: UpdateToneInput): Promise<Tone> {
  const mutationInput: Record<string, unknown> = {id: input.id}

  if (input.label !== undefined) mutationInput.label = input.label
  if (input.description !== undefined) mutationInput.description = input.description

  const data = await graphqlRequest<UpdateContentGenerationToneResponse>(
    token,
    UPDATE_CONTENT_GENERATION_TONE_MUTATION,
    'update tone',
    {input: mutationInput},
  )

  return data.updateContentGenerationTone as Tone
}
