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

import {isSecretPlaceholder} from '../../secret-placeholder.js'

/** Whether an HMAC secret is present and not the export placeholder — i.e. safe to send to the API. */
function hasUsableSecret(secret?: string): secret is string {
  return secret !== undefined && !isSecretPlaceholder(secret, 'WEBHOOKS')
}

export const MISSING_SECRET_REASON = 'Missing or placeholder HMAC secret in the import data'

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

/** Whether a webhook has an HMAC secret that is missing or still the export placeholder, so it can't be imported. */
export function isMissingWebhookSecret(item: WebhookImportItem): boolean {
  return item.security.type === 'hmac' && !hasUsableSecret(item.security.secret)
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

  return {
    algorithm: security.algorithm,
    encoding: security.encoding,
    header: security.header,
    secret: security.secret as string,
    type: 'hmac',
  }
}

/**
 * Build the update security block. A still-placeholder HMAC secret is omitted
 * so the existing secret is left untouched.
 */
function toUpdateSecurity(security: ImportedSecurity): UpdateWebhookListenerSecurity {
  if (security.type === 'none') {
    return {type: 'none'}
  }

  const {algorithm, encoding, header, secret} = security
  const omitSecret = secret !== undefined && isSecretPlaceholder(secret, 'WEBHOOKS')

  return {
    algorithm,
    encoding,
    header,
    type: 'hmac',
    ...(omitSecret || secret === undefined ? {} : {secret}),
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
 * Importer for webhook listeners — matched by label. Webhooks whose HMAC
 * secret is still the export placeholder are skipped.
 */
export function createWebhookImporter(
  transport: WebhookTransport,
  hubId: string,
  parse: (contents: string) => WebhookImportItem[],
): ImporterDefinition<WebhookImportItem, WebhookListener, CreateWebhookListenerInput, UpdateWebhookListenerInput> {
  return {
    buildCreate(item) {
      if (isMissingWebhookSecret(item)) {
        throw new Error(
          'The HMAC secret is missing or still the export placeholder — provide a real secret before importing',
        )
      }

      return {cmsHubId: hubId, label: item.label, schema: item.schema, security: toCreateSecurity(item.security)}
    },
    buildUpdate: (item, existing) => ({
      id: existing.id,
      label: item.label,
      schema: item.schema,
      security: toUpdateSecurity(item.security),
    }),
    decide(item, existing, _index, resolveOnly) {
      // Resolve-only never creates or updates, so a missing/placeholder secret is irrelevant —
      // fall through to the default match, which records the existing id and reports the standard
      // "matched an existing entity ... re-run with --with-dependencies to update it" message.
      if (!resolveOnly && isMissingWebhookSecret(item)) {
        return {kind: 'skip', reason: MISSING_SECRET_REASON}
      }

      return existing === undefined ? {kind: 'create'} : {existing, kind: 'update'}
    },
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
