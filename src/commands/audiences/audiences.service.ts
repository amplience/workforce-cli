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
