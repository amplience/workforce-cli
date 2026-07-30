import type {WebhookListener} from '../../../types/webhooks.js'

import {renderTable} from '../../../lib/table.js'

/** Render the `security` union as a short label for the list table. */
function securityLabel(security: WebhookListener['security']): string {
  return security.type === 'hmac' ? 'HMAC' : 'None'
}

export function renderWebhookListeners(webhooks: WebhookListener[]): string {
  if (webhooks.length === 0) return 'No webhooks found.'

  return renderTable(
    [
      {label: 'ID', width: 28},
      {label: 'Label', width: 24},
      {label: 'Security', width: 10},
      {label: 'URL', width: 32},
      {label: 'Created', width: 26},
      {label: 'Updated', width: 26},
    ],
    webhooks,
    (webhook) => [
      webhook.id,
      webhook.label ?? '',
      securityLabel(webhook.security),
      webhook.url ?? '',
      webhook.createdDate ?? '',
      webhook.updatedDate ?? '',
    ],
  )
}
