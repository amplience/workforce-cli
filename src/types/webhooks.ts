export type WebhookListenerSecurityHMACAlgorithm = 'SHA1' | 'SHA256' | 'SHA384' | 'SHA512'

export type WebhookListenerSecurityHMACEncoding = 'BASE64' | 'HEX'

/**
 * Normalized form of the GraphQL `WebhookListenerSecurity` union. The HMAC
 * `secret` is write-only on the API — it is never returned by a query, so it is
 * intentionally absent here.
 */
export type WebhookListenerSecurity =
  | {
      algorithm: WebhookListenerSecurityHMACAlgorithm
      digestPrefix: null | string
      encoding: WebhookListenerSecurityHMACEncoding
      header: string
      type: 'hmac'
    }
  | {type: 'none'}

/**
 * All top-level properties of the GraphQL `WebhookListener` type. `WebhookListener`
 * has no paginated list properties, so every field is included. The object-typed
 * `cmsHub` and `organization` references are represented by their id. `security`
 * is normalized from the GraphQL union into a discriminated union.
 */
export type WebhookListener = {
  cmsHub: {id: string}
  createdDate: string
  id: string
  label: string
  organization: {id: string}
  schema: string
  security: WebhookListenerSecurity
  updatedDate: string
  url: null | string
}

/** Cursor-based page metadata returned by paginated Amplience connections. */
export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

/** A page of webhook listeners along with the cursors needed to navigate. */
export type WebhookListenersPage = {
  pageInfo: PageInfo
  webhookListeners: WebhookListener[]
}

/**
 * The security configuration provided when creating a webhook. Unlike
 * `WebhookListenerSecurity`, the HMAC variant includes `secret` since it is
 * write-only on the API (only ever sent, never returned by a query).
 */
export type CreateWebhookListenerSecurity =
  | {
      algorithm: WebhookListenerSecurityHMACAlgorithm
      digestPrefix?: string
      encoding: WebhookListenerSecurityHMACEncoding
      header: string
      secret: string
      type: 'hmac'
    }
  | {type: 'none'}

/** Input for creating a webhook listener. */
export type CreateWebhookListenerInput = {
  cmsHubId: string
  label: string
  schema: string
  security: CreateWebhookListenerSecurity
}

/** Cursor-based pagination arguments for listing webhook listeners. */
export type WebhookListenersPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}
