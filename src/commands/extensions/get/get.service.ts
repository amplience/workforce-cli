import type {Extension} from '../../../types/extensions.js'

import {ApiError} from '../../../lib/api-error.js'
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
  let data: GetExtensionResponse
  try {
    data = await graphqlRequest<GetExtensionResponse>(token, GET_EXTENSION_QUERY, 'fetch extension', {id})
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as Extension
}
