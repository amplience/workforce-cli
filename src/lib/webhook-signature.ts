import {createHmac} from 'node:crypto'

import type {WebhookListenerSecurity} from '../types/webhooks.js'

export type HmacSecurity = Extract<WebhookListenerSecurity, {type: 'hmac'}>

// A null prefix is still sent as "<algorithm>=", the form the listener accepts
function resolveDigestPrefix(security: HmacSecurity): string {
  return security.digestPrefix ? `${security.digestPrefix}=` : `${security.algorithm.toLowerCase()}=`
}

/** Sign the exact body that will be sent, using the algorithm, encoding, header and prefix the hub's webhook is configured with. */
export function signBody(body: string, secret: string, security: HmacSecurity): {header: string; value: string} {
  const digest = createHmac(security.algorithm.toLowerCase(), secret)
    .update(body)
    .digest(security.encoding === 'HEX' ? 'hex' : 'base64')

  return {header: security.header, value: `${resolveDigestPrefix(security)}${digest}`}
}
