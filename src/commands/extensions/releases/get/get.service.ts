import type {ExtensionRelease} from '../../../../types/extensions.js'

import {graphqlRequest} from '../../../../lib/graphql.js'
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
  const data = await graphqlRequest<GetExtensionReleaseResponse>(
    token,
    GET_EXTENSION_RELEASE_QUERY,
    'fetch extension release',
    {
      id,
    },
  )

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as ExtensionRelease
}
