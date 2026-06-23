import type {Flow, FlowRunsPagination, FlowsPage, PageInfo} from '../../../types/flows.js'

import {graphqlRequest} from '../../../lib/graphql.js'

const LIST_CONTENT_FLOWS_QUERY = `query ListContentFlows(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      contentFlows( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { id flow status label description createdDate lastRunDate updatedDate } }
      }
    }
  }
}`

type ListContentFlowsResponse = {
  node?: {
    contentFlows?: {
      edges?: Array<{node?: Flow}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of content flows for the given hub from the Amplience GraphQL
 * API. The returned page exposes the flows along with the cursors needed to
 * navigate to the next or previous page.
 */
export async function fetchContentFlows(
  token: string,
  hubId: string,
  pagination: FlowRunsPagination = {},
): Promise<FlowsPage> {
  const data = await graphqlRequest<ListContentFlowsResponse>(token, LIST_CONTENT_FLOWS_QUERY, 'fetch flows', {
    after: pagination.after ?? null,
    before: pagination.before ?? null,
    first: pagination.first ?? null,
    hubId,
    last: pagination.last ?? null,
  })

  const connection = data.node?.contentFlows

  const flows = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {flows, pageInfo}
}
