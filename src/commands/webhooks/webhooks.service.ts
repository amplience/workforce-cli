import type {
  WebhookListener,
  WebhookListenerSecurity,
  WebhookListenerSecurityHMACAlgorithm,
  WebhookListenerSecurityHMACEncoding,
} from '../../types/webhooks.js'

/**
 * GraphQL selection set for every top-level property of the `WebhookListener`
 * type. Shared by every operation (get for now; create/update/list will reuse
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
