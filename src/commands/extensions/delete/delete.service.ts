import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteExtensionResponse = {
  deleteExtension?: boolean
}

const DELETE_EXTENSION_MUTATION = `mutation DeleteExtension($id: ID!) {
  deleteExtension(input: {
    id: $id
  })
}`

/**
 * Delete an extension by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteExtension` mutation.
 */
export async function deleteExtension(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteExtensionResponse>(token, DELETE_EXTENSION_MUTATION, 'delete extension', {
    id,
  })

  return data.deleteExtension ?? false
}
