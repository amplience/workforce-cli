import type {
  PageInfo,
  WebhookListener,
  WebhookListenerSecurity,
  WebhookListenerSecurityHMACAlgorithm,
  WebhookListenerSecurityHMACEncoding,
  WebhookListenersPage,
  WebhookListenersPagination,
} from '../../types/webhooks.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the `WebhookListener`
 * type. Shared by every operation (get, list for now; create/update will reuse
 * it as they're added) so their output shape is consistent. The object-typed
 * references are represented by their id. `security` is a union — an inline
 * fragment is used to select the HMAC-only fields, and `__typename`
 * distinguishes it from the "none" variant.
 */
export const WEBHOOK_FIELDS = `id
      label
      schema
      security {
        __typename
        ... on WebhookListenerSecurityHMAC {
          header
          algorithm
          encoding
          digestPrefix
        }
      }
      cmsHub { id }
      organization { id }
      createdDate
      updatedDate
      url`

type RawSecurity =
  | {
      __typename: 'WebhookListenerSecurityHMAC'
      algorithm: WebhookListenerSecurityHMACAlgorithm
      digestPrefix: null | string
      encoding: WebhookListenerSecurityHMACEncoding
      header: string
    }
  | {__typename: 'WebhookListenerSecurityNone'}

export type RawWebhookListener = Omit<WebhookListener, 'security'> & {security: RawSecurity}

/**
 * Normalize the `WebhookListenerSecurity` union returned by the API (which is
 * discriminated by `__typename`) into the CLI's own discriminated union
 * (discriminated by `type`).
 */
export function normalizeSecurity(raw: RawSecurity): WebhookListenerSecurity {
  if (raw.__typename === 'WebhookListenerSecurityHMAC') {
    return {
      algorithm: raw.algorithm,
      digestPrefix: raw.digestPrefix,
      encoding: raw.encoding,
      header: raw.header,
      type: 'hmac',
    }
  }

  return {type: 'none'}
}

/** Normalize a raw webhook listener from the API into the CLI's `WebhookListener` shape. */
export function normalizeWebhookListener(raw: RawWebhookListener): WebhookListener {
  return {...raw, security: normalizeSecurity(raw.security)}
}

const LIST_WEBHOOK_LISTENERS_QUERY = `query ListWebhookListeners(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      webhookListeners( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { ${WEBHOOK_FIELDS} } }
      }
    }
  }
}`

type ListWebhookListenersResponse = {
  node?: {
    webhookListeners?: {
      edges?: Array<{node?: RawWebhookListener}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of webhook listeners for the given hub from the Amplience
 * GraphQL API. The returned page exposes the webhooks along with the cursors
 * needed to navigate to the next or previous page.
 */
export async function fetchWebhookListeners(
  token: string,
  hubId: string,
  pagination: WebhookListenersPagination = {},
): Promise<WebhookListenersPage> {
  const data = await graphqlRequest<ListWebhookListenersResponse>(
    token,
    LIST_WEBHOOK_LISTENERS_QUERY,
    'fetch webhooks',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
      first: pagination.first ?? null,
      hubId,
      last: pagination.last ?? null,
    },
  )

  const connection = data.node?.webhookListeners

  const webhookListeners = (connection?.edges ?? []).flatMap((edge) =>
    edge.node ? [normalizeWebhookListener(edge.node)] : [],
  )

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, webhookListeners}
}
