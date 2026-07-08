import type {Extension} from '../../../types/extensions.js'

import {graphqlRequest} from '../../../lib/graphql.js'
import {EXTENSION_FIELDS} from '../extensions.service.js'

const GET_EXTENSION_QUERY = `query GetExtension($id: ID!) {
  node(id: $id) {
    ... on Extension {
      ${EXTENSION_FIELDS}
    }
  }
}`

type GetExtensionResponse = {
  node?: null | Partial<Extension>
}

/**
 * Fetch a single extension by its id from the Amplience GraphQL API. Returns
 * `undefined` when no extension matches the given id.
 */
export async function fetchExtension(token: string, id: string): Promise<Extension | undefined> {
  const data = await graphqlRequest<GetExtensionResponse>(token, GET_EXTENSION_QUERY, 'fetch extension', {
    id,
  })

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as Extension
}
