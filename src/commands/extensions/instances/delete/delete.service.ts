import {graphqlRequest} from '../../../../lib/graphql.js'

type DeleteExtensionInstanceResponse = {
  deleteExtensionInstance?: boolean
}

const DELETE_EXTENSION_INSTANCE_MUTATION = `mutation DeleteExtensionInstance($id: ID!) {
  deleteExtensionInstance(input: {
    id: $id
  })
}`

/**
 * Delete an extension instance by its id via the Amplience GraphQL API. Returns
 * the boolean result of the `deleteExtensionInstance` mutation.
 */
export async function deleteExtensionInstance(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteExtensionInstanceResponse>(
    token,
    DELETE_EXTENSION_INSTANCE_MUTATION,
    'delete extension instance',
    {id},
  )

  return data.deleteExtensionInstance ?? false
}
