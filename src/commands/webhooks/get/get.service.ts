import type {WebhookListener} from '../../../types/webhooks.js'

import {graphqlRequest} from '../../../lib/graphql.js'
import {normalizeWebhookListener, type RawWebhookListener, WEBHOOK_FIELDS} from '../webhooks.service.js'

const GET_WEBHOOK_LISTENER_QUERY = `query GetWebhookListener($id: ID!) {
  node(id: $id) {
    ... on WebhookListener {
      ${WEBHOOK_FIELDS}
    }
  }
}`

type GetWebhookListenerResponse = {
  node?: null | Partial<RawWebhookListener>
}

/**
 * Fetch a single webhook listener by its id from the Amplience GraphQL API.
 * Returns `undefined` when no webhook matches the given id.
 */
export async function fetchWebhookListener(token: string, id: string): Promise<undefined | WebhookListener> {
  const data = await graphqlRequest<GetWebhookListenerResponse>(token, GET_WEBHOOK_LISTENER_QUERY, 'fetch webhook', {
    id,
  })

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return normalizeWebhookListener(node as RawWebhookListener)
}
