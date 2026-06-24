import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteContentFlowResponse = {
  deleteContentFlow?: boolean
}

const DELETE_CONTENT_FLOW_MUTATION = `mutation DeleteContentFlow($id: ID!) {
  deleteContentFlow(input: {
    id: $id
  })
}`

/**
 * Delete a content flow by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteContentFlow` mutation.
 */
export async function deleteContentFlow(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteContentFlowResponse>(token, DELETE_CONTENT_FLOW_MUTATION, 'delete flow', {
    id,
  })

  return data.deleteContentFlow ?? false
}
