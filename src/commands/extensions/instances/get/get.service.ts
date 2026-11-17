import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {graphqlRequest} from '../../../../lib/graphql.js'
import {EXPORTED_INSTANCE_BODY} from '../export/export.service.js'

const GET_EXTENSION_INSTANCE_QUERY = `query GetExtensionInstance($id: ID!) {
  node(id: $id) {
    ... on ExtensionInstance {
      ${EXPORTED_INSTANCE_BODY}
    }
  }
}`

type GetExtensionInstanceResponse = {
  node?: null | Partial<ExportedExtensionInstance>
}

/**
 * Fetch a single extension instance by its id from the Amplience GraphQL API, with the
 * same properties as an exported instance (but `env` is returned as-is, without secret placeholders).
 * Returns `undefined` when no instance matches the given id.
 */
export async function fetchExtensionInstance(
  token: string,
  id: string,
): Promise<ExportedExtensionInstance | undefined> {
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

  return node as ExportedExtensionInstance
}
