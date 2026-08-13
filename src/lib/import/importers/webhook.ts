import type {
  CreateWebhookListenerInput,
  CreateWebhookListenerSecurity,
  UpdateWebhookListenerInput,
  UpdateWebhookListenerSecurity,
  WebhookListener,
  WebhookListenerSecurityHMACAlgorithm,
  WebhookListenerSecurityHMACEncoding,
} from '../../../types/webhooks.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

const WEBHOOK_SECRET_PLACEHOLDER_PREFIX = 'WORKFORCE_CLI_WEBHOOK_SECRET'

/** Whether a secret is still the `{{WORKFORCE_CLI_WEBHOOK_SECRET:<label>}}` export placeholder. */
function isPlaceholderSecret(secret: string): boolean {
  return secret.startsWith(`{{${WEBHOOK_SECRET_PLACEHOLDER_PREFIX}:`) && secret.endsWith('}}')
}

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

/**
 * Build the update security block. When `rejectPlaceholderSecrets` is set, a
 * still-placeholder HMAC secret is omitted so the existing secret is left
 * untouched; otherwise the secret is sent as-is (matching flow dependency
 * import, which sends placeholders literally).
 */
function toUpdateSecurity(
  security: ImportedSecurity,
  rejectPlaceholderSecrets: boolean,
): UpdateWebhookListenerSecurity {
  if (security.type === 'none') {
    return {type: 'none'}
  }

  const {algorithm, encoding, header, secret} = security
  const omitSecret = rejectPlaceholderSecrets && secret !== undefined && isPlaceholderSecret(secret)

  return {
    algorithm,
    encoding,
    header,
    type: 'hmac',
    ...(omitSecret ? {} : {secret: secret ?? ''}),
  }
}

function toItem(parsed: unknown, location: string): WebhookImportItem {
  const data = parsed as WebhookImportItem
  if (typeof data?.label !== 'string' || typeof data?.schema !== 'string') {
    throw new TypeError(`${location} must contain "label" and "schema" string properties`)
  }

  return data
}

/**
 * Importer for webhook listeners — matched by label. When
 * `rejectPlaceholderSecrets` is set (the standalone `webhooks import` command),
 * creating a webhook whose HMAC secret is still the export placeholder fails, and
 * updating one omits the placeholder secret. Left off (the default) for flow
 * dependency import, which sends secret placeholders literally.
 */
export function createWebhookImporter(
  transport: WebhookTransport,
  hubId: string,
  parse: (contents: string) => WebhookImportItem[],
  rejectPlaceholderSecrets = false,
): ImporterDefinition<WebhookImportItem, WebhookListener, CreateWebhookListenerInput, UpdateWebhookListenerInput> {
  return {
    buildCreate(item) {
      const security = toCreateSecurity(item.security)
      if (rejectPlaceholderSecrets && security.type === 'hmac' && isPlaceholderSecret(security.secret)) {
        throw new Error('The HMAC secret is still the export placeholder — provide a real secret before importing')
      }

      return {cmsHubId: hubId, label: item.label, schema: item.schema, security}
    },
    buildUpdate: (item, existing) => ({
      id: existing.id,
      label: item.label,
      schema: item.schema,
      security: toUpdateSecurity(item.security, rejectPlaceholderSecrets),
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
