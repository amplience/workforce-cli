import type {ExtensionInstance} from '../../../../types/extensions.js'

import {graphqlRequest} from '../../../../lib/graphql.js'
import {EXTENSION_INSTANCE_FIELDS} from '../instances.service.js'

const GET_EXTENSION_INSTANCE_QUERY = `query GetExtensionInstance($id: ID!) {
  node(id: $id) {
    ... on ExtensionInstance {
      ${EXTENSION_INSTANCE_FIELDS}
    }
  }
}`

type GetExtensionInstanceResponse = {
  node?: null | Partial<ExtensionInstance>
}

/**
 * Fetch a single extension instance by its id from the Amplience GraphQL API.
 * Returns `undefined` when no instance matches the given id.
 */
export async function fetchExtensionInstance(token: string, id: string): Promise<ExtensionInstance | undefined> {
  const data = await graphqlRequest<GetExtensionInstanceResponse>(
    token,
    GET_EXTENSION_INSTANCE_QUERY,
    'fetch extension instance',
    {id},
  )

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as ExtensionInstance
}
