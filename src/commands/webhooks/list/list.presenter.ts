import type {WebhookListener} from '../../../types/webhooks.js'

import {renderTable} from '../../../lib/table.js'

function securityLabel(security: WebhookListener['security']): string {
  return security.type === 'hmac' ? 'HMAC' : 'None'
}

export function renderWebhookListeners(webhooks: WebhookListener[]): string {
  if (webhooks.length === 0) return 'No webhooks found.'

  return renderTable(
    [
      {autoWidth: true, label: 'ID', neverDrop: true},
      {label: 'Label', neverDrop: true, width: 24},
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
