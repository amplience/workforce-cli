import {graphqlRequest} from './graphql.js'

const LIST_CONTENT_FLOW_RUNS_QUERY = `query ListContentFlowRuns(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      contentFlowRuns( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { id status label createdDate updatedDate tags attributes { key value } } }
      }
    }
  }
}`

const GET_CONTENT_FLOW_RUN_QUERY = `query GetContentFlowRun($id: ID!) {
  node(id: $id) {
    ... on ContentFlowRun {
      id
      status
      label
      createdDate
      updatedDate
      tags
      attributes { key value }
    }
  }
}`

const GET_CONTENT_FLOW_QUERY = `query GetContentFlow($id: ID!) {
  node(id: $id) {
    ... on ContentFlow {
      id
      label
      description
      status
      flow
      createdDate
      updatedDate
      lastRunDate
    }
  }
}`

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

export type FlowRunAttribute = {
  key: string
  value: string
}

export type FlowRun = {
  attributes: FlowRunAttribute[]
  createdDate: string
  id: string
  label: string
  status: string
  tags: string[]
  updatedDate: string
}

export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

export type FlowRunsPage = {
  pageInfo: PageInfo
  runs: FlowRun[]
}

export type FlowRunsPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}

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
 * to navigate to the next or previous page.
 */
export async function fetchContentFlowRuns(
  token: string,
  hubId: string,
  pagination: FlowRunsPagination = {},
): Promise<FlowRunsPage> {
  const data = await graphqlRequest<ListContentFlowRunsResponse>(
    token,
    LIST_CONTENT_FLOW_RUNS_QUERY,
    'fetch flow runs',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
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

type GetContentFlowRunResponse = {
  node?: null | Partial<FlowRun>
}

/**
 * Fetch a single content flow run by its id from the Amplience GraphQL API.
 * Returns `undefined` when no run matches the given id.
 */
export async function fetchContentFlowRun(token: string, id: string): Promise<FlowRun | undefined> {
  const data = await graphqlRequest<GetContentFlowRunResponse>(token, GET_CONTENT_FLOW_RUN_QUERY, 'fetch flow run', {
    id,
  })

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as FlowRun
}

export type Flow = {
  createdDate: string
  description: string
  flow: string
  id: string
  label: string
  lastRunDate: null | string
  status: string
  updatedDate: string
}

export type FlowsPage = {
  flows: Flow[]
  pageInfo: PageInfo
}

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

type GetContentFlowResponse = {
  node?: null | Partial<Flow>
}

/**
 * Fetch a single content flow by its id from the Amplience GraphQL API.
 * Returns `undefined` when no flow matches the given id.
 */
export async function fetchContentFlow(token: string, id: string): Promise<Flow | undefined> {
  const data = await graphqlRequest<GetContentFlowResponse>(token, GET_CONTENT_FLOW_QUERY, 'fetch flow', {
    id,
  })

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as Flow
}
