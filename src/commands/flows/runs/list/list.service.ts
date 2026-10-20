import type {FlowRun, FlowRunsFilter, FlowRunsPage, FlowRunsPagination, PageInfo} from '../../../../types/flows.js'

import {graphqlRequest} from '../../../../lib/graphql.js'

const LIST_CONTENT_FLOW_RUNS_QUERY = `query ListContentFlowRuns(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
  $filter: ContentFlowRunFilterInput
) {
  node(id: $hubId) {
    ... on CMSHub {
      contentFlowRuns(
        first: $first
        last: $last
        before: $before
        after: $after
        filter: $filter
      ) {
        pageInfo {
          hasNextPage
          hasPreviousPage
          startCursor
          endCursor
        }
        edges {
          node {
            id
            status
            label
            createdDate
            updatedDate
            tags
            attributes { key value }
          }
        }
      }
    }
  }
}`

type ListContentFlowRunsResponse = {
  node?: {
    contentFlowRuns?: {
      edges?: Array<{node?: FlowRun}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of content flow runs for the given hub from the Amplience
 * GraphQL API. The returned page exposes the runs along with the cursors needed
 * to navigate to the next or previous page. When `filter.statuses` is
 * non-empty only runs with one of those statuses are returned.
 */
export async function fetchContentFlowRuns(
  token: string,
  hubId: string,
  pagination: FlowRunsPagination = {},
  filter: FlowRunsFilter = {},
): Promise<FlowRunsPage> {
  const data = await graphqlRequest<ListContentFlowRunsResponse>(
    token,
    LIST_CONTENT_FLOW_RUNS_QUERY,
    'fetch flow runs',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
      filter: filter.statuses?.length ? {statuses: filter.statuses} : null,
      first: pagination.first ?? null,
      hubId,
      last: pagination.last ?? null,
    },
  )

  const connection = data.node?.contentFlowRuns

  const runs = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, runs}
}
