import type {
  CreateWebhookListenerInput,
  CreateWebhookListenerSecurity,
  UpdateWebhookListenerInput,
  WebhookListener,
  WebhookListenerSecurityHMACAlgorithm,
  WebhookListenerSecurityHMACEncoding,
} from '../../../types/webhooks.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** The security block of an exported webhook, whose HMAC secret is a placeholder. */
type ImportedSecurity =
  | {
      algorithm: WebhookListenerSecurityHMACAlgorithm
      encoding: WebhookListenerSecurityHMACEncoding
      header: string
      secret?: string
      type: 'hmac'
    }
  | {type: 'none'}

/** A webhook listener as read from an exported dependency file. */
export type WebhookImportItem = {
  id?: string
  label: string
  schema: string
  security: ImportedSecurity
  url?: null | string
}

export type WebhookTransport = ImporterTransport<
  WebhookListener,
  CreateWebhookListenerInput,
  UpdateWebhookListenerInput
>

function toCreateSecurity(security: ImportedSecurity): CreateWebhookListenerSecurity {
  if (security.type === 'none') {
    return {type: 'none'}
  }

  // The secret is sent exactly as it appears (a placeholder passes through unchanged).
  return {
    algorithm: security.algorithm,
    encoding: security.encoding,
    header: security.header,
    secret: security.secret ?? '',
    type: 'hmac',
  }
}

function toItem(parsed: unknown, location: string): WebhookImportItem {
  const data = parsed as WebhookImportItem
  if (typeof data?.label !== 'string' || typeof data?.schema !== 'string') {
    throw new TypeError(`${location} must contain "label" and "schema" string properties`)
  }

  return data
}

/** Importer for webhook listeners — matched by label. */
export function createWebhookImporter(
  transport: WebhookTransport,
  hubId: string,
  parse: (contents: string) => WebhookImportItem[],
): ImporterDefinition<WebhookImportItem, WebhookListener, CreateWebhookListenerInput, UpdateWebhookListenerInput> {
  return {
    buildCreate: (item) => ({
      cmsHubId: hubId,
      label: item.label,
      schema: item.schema,
      security: toCreateSecurity(item.security),
    }),
    buildUpdate: (item, existing) => ({
      id: existing.id,
      label: item.label,
      schema: item.schema,
      security: toCreateSecurity(item.security),
    }),
    existingKey: (entity) => entity.label,
    kind: 'webhook',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toWebhookItem}
