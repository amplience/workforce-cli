import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteContentGenerationToneResponse = {
  deleteContentGenerationTone?: boolean
}

const DELETE_CONTENT_GENERATION_TONE_MUTATION = `mutation DeleteContentGenerationTone($id: ID!) {
  deleteContentGenerationTone(input: {
    id: $id
  })
}`

/**
 * Delete a tone of voice by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteContentGenerationTone` mutation.
 */
export async function deleteContentGenerationTone(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteContentGenerationToneResponse>(
    token,
    DELETE_CONTENT_GENERATION_TONE_MUTATION,
    'delete tone',
    {id},
  )

  return data.deleteContentGenerationTone ?? false
}
