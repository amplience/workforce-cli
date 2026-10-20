import type {FlowRun, FlowRunsFilter, FlowRunsPage, FlowRunsPagination, PageInfo} from '../../../../types/flows.js'

import {ApiError} from '../../../../lib/api-error.js'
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
            label
            flow {
              id
            }
            status
            createdDate
            updatedDate
            tags
            attributes { key value }
            cmsHub {
              id
            }
            organization {
              id
            }
            invoker {
              ... on User {
                id
                __typename
              }
              ... on WebhookListener {
                id
                __typename
              }
            }
          }
        }
      }
    }
  }
}`

const LIST_CONTENT_FLOW_RUNS_BY_FLOW_QUERY = `query ListContentFlowRuns(
  $flowId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
  $filter: ContentFlowRunFilterInput
) {
  node(id: $flowId) {
    ... on ContentFlow {
      runs(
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
            label
            flow {
              id
            }
            status
            createdDate
            updatedDate
            tags
            attributes { key value }
            cmsHub {
              id
            }
            organization {
              id
            }
            invoker {
              ... on User {
                id
                __typename
              }
              ... on WebhookListener {
                id
                __typename
              }
            }
          }
        }
      }
    }
  }
}`

type RunsConnection = {
  edges?: Array<{node?: FlowRun}>
  pageInfo?: PageInfo
}

type ListContentFlowRunsResponse = {
  node?: {
    contentFlowRuns?: RunsConnection
  }
}

type ListContentFlowRunsByFlowResponse = {
  node?: null | {
    runs?: RunsConnection
  }
}

function flowNotFound(flowId: string): ApiError {
  return new ApiError(
    `No flow found with id "${flowId}". Run "workforce flows list" to see available flow IDs.`,
    'graphql',
  )
}

async function fetchFlowRunsConnection(
  token: string,
  flowId: string,
  variables: Record<string, unknown>,
): Promise<RunsConnection> {
  let data: ListContentFlowRunsByFlowResponse
  try {
    data = await graphqlRequest<ListContentFlowRunsByFlowResponse>(
      token,
      LIST_CONTENT_FLOW_RUNS_BY_FLOW_QUERY,
      'fetch flow runs',
      {...variables, flowId},
    )
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${flowId}"`)) {
      throw flowNotFound(flowId)
    }

    throw error
  }

  // The `... on ContentFlow` fragment leaves `runs` absent when the id is unknown or not a flow.
  if (!data.node?.runs) {
    throw flowNotFound(flowId)
  }

  return data.node.runs
}

async function fetchHubRunsConnection(
  token: string,
  hubId: string,
  variables: Record<string, unknown>,
): Promise<RunsConnection | undefined> {
  const data = await graphqlRequest<ListContentFlowRunsResponse>(
    token,
    LIST_CONTENT_FLOW_RUNS_QUERY,
    'fetch flow runs',
    {...variables, hubId},
  )

  return data.node?.contentFlowRuns
}

/**
 * Fetch a page of content flow runs from the Amplience GraphQL API: the runs of
 * `filter.flowId` when given, otherwise every run on the given hub. The returned
 * page exposes the runs along with the cursors needed to navigate to the next
 * or previous page. When `filter.statuses` is non-empty only runs with one of
 * those statuses are returned.
 */
export async function fetchContentFlowRuns(
  token: string,
  hubId: string,
  pagination: FlowRunsPagination = {},
  filter: FlowRunsFilter = {},
): Promise<FlowRunsPage> {
  const variables = {
    after: pagination.after ?? null,
    before: pagination.before ?? null,
    filter: filter.statuses?.length ? {statuses: filter.statuses} : null,
    first: pagination.first ?? null,
    last: pagination.last ?? null,
  }

  const connection =
    filter.flowId === undefined
      ? await fetchHubRunsConnection(token, hubId, variables)
      : await fetchFlowRunsConnection(token, filter.flowId, variables)

  const runs = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, runs}
}
