import type {WebhookListener} from '../../../types/webhooks.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/** Render the security configuration as a short human-readable summary. */
function renderSecurity(security: WebhookListener['security']): string {
  if (security.type === 'none') {
    return 'None'
  }

  return `HMAC (header: ${security.header}, algorithm: ${security.algorithm}, encoding: ${security.encoding})`
}

/** Render an updated webhook as a Name/Value table. */
export function renderUpdatedWebhookListener(webhook: WebhookListener): string {
  return renderKeyValueTable('Webhook', [
    ['ID', webhook.id],
    ['Label', webhook.label],
    ['Schema', webhook.schema],
    ['Security', renderSecurity(webhook.security)],
    ['URL', webhook.url ?? ''],
    ['Hub', webhook.cmsHub?.id ?? ''],
    ['Organization', webhook.organization?.id ?? ''],
    ['Created', webhook.createdDate],
    ['Updated', webhook.updatedDate],
  ])
}
