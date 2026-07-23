import type {ExtensionRelease} from '../../../../types/extensions.js'

import {ApiError, graphqlRequest} from '../../../../lib/graphql.js'
import {EXTENSION_RELEASE_FIELDS} from '../releases.service.js'

const GET_EXTENSION_RELEASE_QUERY = `query GetExtensionRelease($id: ID!) {
  node(id: $id) {
    ... on ExtensionRelease {
      ${EXTENSION_RELEASE_FIELDS}
    }
  }
}`

type GetExtensionReleaseResponse = {
  node?: null | Partial<ExtensionRelease>
}

/**
 * Fetch a single extension release by its id from the Amplience GraphQL API.
 * Returns `undefined` when no release matches the given id.
 */
export async function fetchExtensionRelease(token: string, id: string): Promise<ExtensionRelease | undefined> {
  let data: GetExtensionReleaseResponse
  try {
    data = await graphqlRequest<GetExtensionReleaseResponse>(
      token,
      GET_EXTENSION_RELEASE_QUERY,
      'fetch extension release',
      {id},
    )
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as ExtensionRelease
}
