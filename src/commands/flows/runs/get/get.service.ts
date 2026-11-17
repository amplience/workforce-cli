import type {FlowRun} from '../../../../types/flows.js'

import {ApiError} from '../../../../lib/api-error.js'
import {graphqlRequest} from '../../../../lib/graphql.js'

const GET_CONTENT_FLOW_RUN_QUERY = `query GetContentFlowRun($id: ID!) {
  node(id: $id) {
    ... on ContentFlowRun {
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
}`

type GetContentFlowRunResponse = {
  node?: null | Partial<FlowRun>
}

/**
 * Fetch a single content flow run by its id from the Amplience GraphQL API.
 * Returns `undefined` when no run matches the given id.
 */
export async function fetchContentFlowRun(token: string, id: string): Promise<FlowRun | undefined> {
  let data: GetContentFlowRunResponse
  try {
    data = await graphqlRequest<GetContentFlowRunResponse>(token, GET_CONTENT_FLOW_RUN_QUERY, 'fetch flow run', {id})
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as FlowRun
}
