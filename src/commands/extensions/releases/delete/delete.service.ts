import {graphqlRequest} from '../../../../lib/graphql.js'

type DeleteExtensionReleaseResponse = {
  deleteExtensionRelease?: boolean
}

const DELETE_EXTENSION_RELEASE_MUTATION = `mutation DeleteExtensionRelease($id: ID!) {
  deleteExtensionRelease(input: {
    id: $id
  })
}`

/**
 * Delete an extension release by its id via the Amplience GraphQL API. Returns
 * the boolean result of the `deleteExtensionRelease` mutation.
 */
export async function deleteExtensionRelease(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteExtensionReleaseResponse>(
    token,
    DELETE_EXTENSION_RELEASE_MUTATION,
    'delete extension release',
    {id},
  )

  return data.deleteExtensionRelease ?? false
}
