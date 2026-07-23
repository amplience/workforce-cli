import type {Flow} from '../../../types/flows.js'

import {ApiError, graphqlRequest} from '../../../lib/graphql.js'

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

type GetContentFlowResponse = {
  node?: null | Partial<Flow>
}

/**
 * Fetch a single content flow by its id from the Amplience GraphQL API.
 * Returns `undefined` when no flow matches the given id.
 */
export async function fetchContentFlow(token: string, id: string): Promise<Flow | undefined> {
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

  return node as Flow
}
