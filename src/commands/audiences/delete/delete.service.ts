import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteAudienceResponse = {
  deleteContentGenerationAudience?: boolean
}

const DELETE_AUDIENCE_MUTATION = `mutation DeleteContentGenerationAudience($id: ID!) {
  deleteContentGenerationAudience(input: {
    id: $id
  })
}`

export async function deleteAudience(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteAudienceResponse>(token, DELETE_AUDIENCE_MUTATION, 'delete audience', {
    id,
  })

  return data.deleteContentGenerationAudience ?? false
}
