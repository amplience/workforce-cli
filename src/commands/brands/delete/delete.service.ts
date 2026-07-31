import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteBrandResponse = {
  deleteContentGenerationBrandVoice?: boolean
}

const DELETE_BRAND_MUTATION = `mutation DeleteContentGenerationBrandVoice($id: ID!) {
  deleteContentGenerationBrandVoice(input: {
    id: $id
  })
}`

export async function deleteBrand(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteBrandResponse>(token, DELETE_BRAND_MUTATION, 'delete brand', {
    id,
  })

  return data.deleteContentGenerationBrandVoice ?? false
}
