import type {Flow, FlowRunsPagination, FlowsPage, FlowStatus, PageInfo} from '../../types/flows.js'

import {ApiError} from '../../lib/api-error.js'
import {graphqlRequest} from '../../lib/graphql.js'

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
      cmsHub { id }
    }
  }
}`

type GetContentFlowResponse = {
  node?: null | (Partial<Flow> & {cmsHub?: null | {id: string}})
}

export type FlowWithHubId = {flow: Flow; hubId: string | undefined}

export async function fetchContentFlowWithHubId(token: string, id: string): Promise<FlowWithHubId | undefined> {
  let data: GetContentFlowResponse
  try {
    data = await graphqlRequest<GetContentFlowResponse>(token, GET_CONTENT_FLOW_QUERY, 'fetch flow', {id})
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  const {cmsHub, ...flow} = node
  return {flow: flow as Flow, hubId: cmsHub?.id}
}

export async function fetchContentFlow(token: string, id: string): Promise<Flow | undefined> {
  const result = await fetchContentFlowWithHubId(token, id)
  return result?.flow
}

const GET_CONTENT_FLOW_HUB_QUERY = `query GetContentFlowHub($id: ID!) {
  node(id: $id) {
    ... on ContentFlow {
      cmsHub { id }
    }
  }
}`

type GetContentFlowHubResponse = {
  node?: null | {cmsHub?: null | {id: string}}
}

export async function fetchContentFlowHubId(token: string, id: string): Promise<string | undefined> {
  const data = await graphqlRequest<GetContentFlowHubResponse>(token, GET_CONTENT_FLOW_HUB_QUERY, 'fetch flow hub', {
    id,
  })
  return data.node?.cmsHub?.id
}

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

export type CreatedFlow = {
  description?: string
  flow?: string
  id: string
  label?: string
}

export type CreateFlowInput = {
  cmsHubId: string
  description: string
  flow: string
  label: string
}

type CreateContentFlowResponse = {
  createContentFlow?: CreatedFlow
}

const CREATE_CONTENT_FLOW_MUTATION = `mutation CreateContentFlow(
  $label: String!
  $description: String!
  $flow: String!
  $cmsHubId: ID!
) {
  createContentFlow(input: {
    label: $label
    description: $description
    flow: $flow
    cmsHubId: $cmsHubId
  }) {
    id
    label
    description
  }
}`

/**
 * Create a content flow via the Amplience GraphQL API. All of `label`,
 * `description`, `flow` and `cmsHubId` are required. Returns the created flow.
 */
export async function createContentFlow(token: string, input: CreateFlowInput): Promise<CreatedFlow> {
  const data = await graphqlRequest<CreateContentFlowResponse>(token, CREATE_CONTENT_FLOW_MUTATION, 'create flow', {
    cmsHubId: input.cmsHubId,
    description: input.description,
    flow: input.flow,
    label: input.label,
  })

  return data.createContentFlow as CreatedFlow
}

export type UpdatedFlow = {
  description?: string
  flow?: string
  id: string
  label?: string
}

export type UpdateFlowInput = {
  description?: string
  flow?: string
  id: string
  label?: string
}

type UpdateContentFlowResponse = {
  updateContentFlow?: UpdatedFlow
}

const OPTIONAL_FIELDS = ['label', 'description', 'flow'] as const

/**
 * Update a content flow via the Amplience GraphQL API. Only the `id` is
 * required; `label`, `description` and `flow` are optional and only the
 * properties present on `input` are included in the mutation arguments,
 * selection set and variables. Returns the updated flow.
 */
export async function updateContentFlow(token: string, input: UpdateFlowInput): Promise<UpdatedFlow> {
  const providedFields = OPTIONAL_FIELDS.filter((name) => input[name] !== undefined)

  const variableDefinitions = ['$id: ID!', ...providedFields.map((name) => `$${name}: String`)]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]
  const selectionSet = ['id', ...providedFields.map((name) => name)]

  const UPDATE_CONTENT_FLOW_MUTATION = `mutation UpdateContentFlow(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateContentFlow(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${selectionSet.join('\n      ')}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<UpdateContentFlowResponse>(
    token,
    UPDATE_CONTENT_FLOW_MUTATION,
    'update flow',
    variables,
  )

  return data.updateContentFlow as UpdatedFlow
}

type SetContentFlowStatusResponse = {
  setContentFlowStatus?: boolean
}

const SET_CONTENT_FLOW_STATUS_MUTATION = `
  mutation ($input: SetContentFlowStatusInput!) {
    setContentFlowStatus(input: $input)
  }
`

/** Enable or disable a content flow via the Amplience GraphQL API. */
export async function setContentFlowStatus(token: string, id: string, status: FlowStatus): Promise<boolean> {
  const data = await graphqlRequest<SetContentFlowStatusResponse>(
    token,
    SET_CONTENT_FLOW_STATUS_MUTATION,
    'set flow status',
    {input: {id, status}},
  )

  return data.setContentFlowStatus ?? false
}

const EXPORT_PAGE_SIZE = 50

/**
 * Fetch every content flow for the given hub by paginating through the
 * Amplience GraphQL API until there are no further pages.
 */
export async function fetchAllContentFlows(token: string, hubId: string): Promise<Flow[]> {
  const flows: Flow[] = []

  let after: string | undefined

  // Keep requesting pages until the API reports that no further pages remain.
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchContentFlows(token, hubId, {after, first: EXPORT_PAGE_SIZE})

    flows.push(...page.flows)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return flows
}
