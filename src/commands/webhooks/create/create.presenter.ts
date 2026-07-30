import type {WebhookListener} from '../../../types/webhooks.js'

import {renderKeyValueTable} from '../../../lib/table.js'

/** Render the `security` union as a short human-readable summary. */
function renderSecurity(security: WebhookListener['security']): string {
  if (security.type === 'none') {
    return 'None'
  }

  return `HMAC (header: ${security.header}, algorithm: ${security.algorithm}, encoding: ${security.encoding})`
}

/**
 * Render a created webhook listener as a Name/Value table. Object-typed
 * references are shown by their id; the full `schema` and `security`
 * configuration is available via `--json`.
 */
export function renderCreatedWebhookListener(webhook: WebhookListener): string {
  return renderKeyValueTable('Webhook', [
    ['ID', webhook.id],
    ['Label', webhook.label ?? ''],
    ['Schema', webhook.schema ?? ''],
    ['Security', renderSecurity(webhook.security)],
    ['URL', webhook.url ?? ''],
    ['Hub', webhook.cmsHub?.id ?? ''],
    ['Organization', webhook.organization?.id ?? ''],
    ['Created', webhook.createdDate ?? ''],
    ['Updated', webhook.updatedDate ?? ''],
  ])
}
