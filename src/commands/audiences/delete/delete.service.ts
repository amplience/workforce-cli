import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteAudienceResponse = {
  deleteContentGenerationAudience?: boolean
}

const DELETE_AUDIENCE_MUTATION = `mutation DeleteContentGenerationAudience($id: ID!) {
  deleteContentGenerationAudience(input: {
    id: $id
  })
}`

/**
 * Delete an audience by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteContentGenerationAudience` mutation.
 */
export async function deleteAudience(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteAudienceResponse>(token, DELETE_AUDIENCE_MUTATION, 'delete audience', {
    id,
  })

  return data.deleteContentGenerationAudience ?? false
}
