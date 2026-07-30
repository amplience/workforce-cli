import type {ImportAction, ImportActionCounts} from '../../../types/import.js'
import type {
  CreateWebhookListenerSecurity,
  UpdateWebhookListenerSecurity,
  WebhookListener,
} from '../../../types/webhooks.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {
  createWebhookListener,
  fetchAllWebhookListeners,
  isPlaceholderSecret,
  updateWebhookListener,
} from '../webhooks.service.js'

const HMAC_ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'] as const
const HMAC_ENCODINGS = ['BASE64', 'HEX'] as const

export type ImportWebhook = {
  label: string
  schema: string
  security: CreateWebhookListenerSecurity
}

export type SkipReason = 'duplicate-existing' | 'duplicate-import' | 'exists'

export type ImportResult = {
  action: ImportAction
  error?: string
  reason?: SkipReason
  webhook: ImportWebhook
}

export type ImportSummary = ImportActionCounts & {
  dryRun: boolean
  results: ImportResult[]
  total: number
}

/**
 * Parse the contents of an import file into webhook objects. The file may be
 * either a JSON array of webhook objects or newline-delimited JSON (`.jsonl`)
 * with one webhook object per line. Each webhook must contain string `label`
 * and `schema` properties and a `security` object. Any `id` property is
 * ignored: webhooks are matched by `label` on import because ids are not
 * stable across hubs.
 */
export function parseWebhooks(contents: string): ImportWebhook[] {
  return parseImportFile(contents, toWebhook, {arrayTypeError: 'File must contain a JSON array of webhooks'})
}

/**
 * Validate a parsed value as a webhook object and normalise it into an
 * `ImportWebhook`. `location` describes where the value came from (e.g. a line
 * or array index) and is used in error messages.
 */
function toWebhook(parsed: unknown, location: string): ImportWebhook {
  const data = parsed as {label?: unknown; schema?: unknown; security?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.schema !== 'string') {
    throw new TypeError(`${location} must contain "label" and "schema" string properties`)
  }

  return {label: data.label, schema: data.schema, security: toSecurity(data.security, location)}
}

/** Validate the `security` property of a parsed webhook object. */
function toSecurity(raw: unknown, location: string): CreateWebhookListenerSecurity {
  const security = raw as Partial<CreateWebhookListenerSecurity> | undefined

  if (security?.type === 'none') {
    return {type: 'none'}
  }

  if (security?.type !== 'hmac') {
    return throwSecurityError(location)
  }

  const {algorithm, encoding, header, secret} = security

  if (
    typeof header !== 'string' ||
    typeof secret !== 'string' ||
    !HMAC_ALGORITHMS.includes(algorithm as (typeof HMAC_ALGORITHMS)[number]) ||
    !HMAC_ENCODINGS.includes(encoding as (typeof HMAC_ENCODINGS)[number])
  ) {
    return throwSecurityError(location)
  }

  return {
    algorithm: algorithm as (typeof HMAC_ALGORITHMS)[number],
    encoding: encoding as (typeof HMAC_ENCODINGS)[number],
    header,
    secret,
    type: 'hmac',
  }
}

function throwSecurityError(location: string): never {
  throw new TypeError(
    `${location} must contain a "security" object with "type": "none", or "type": "hmac" with "header", "secret" strings and valid "algorithm" (${HMAC_ALGORITHMS.join(', ')}) and "encoding" (${HMAC_ENCODINGS.join(', ')}) values`,
  )
}

/**
 * Find the labels that appear more than once in a list of webhooks. Duplicated
 * labels are ambiguous — we cannot tell which webhook to match against — so
 * webhooks carrying them are ignored on import rather than created or updated.
 */
export function findDuplicateLabels(webhooks: ImportWebhook[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const {label} of webhooks) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

export type ExistingWebhookListeners = {
  /** Labels that map to exactly one existing webhook, keyed by label. */
  byLabel: Map<string, WebhookListener>
  /** Labels shared by more than one existing webhook, which are ignored on import. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's existing webhooks, split into those with a unique label and
 * the set of labels shared by more than one webhook. Webhooks are matched by
 * label rather than id because ids are not stable across hubs. A label used by
 * more than one existing webhook is ambiguous, so imported webhooks with that
 * label are ignored rather than updating an arbitrary match.
 */
export async function fetchExistingWebhookListeners(token: string, hubId: string): Promise<ExistingWebhookListeners> {
  const webhookListeners = await fetchAllWebhookListeners(token, hubId)

  const counts = new Map<string, number>()
  for (const webhookListener of webhookListeners) {
    counts.set(webhookListener.label, (counts.get(webhookListener.label) ?? 0) + 1)
  }

  const byLabel = new Map<string, WebhookListener>()
  const duplicateLabels = new Set<string>()
  for (const webhookListener of webhookListeners) {
    if ((counts.get(webhookListener.label) ?? 0) > 1) {
      duplicateLabels.add(webhookListener.label)
    } else {
      byLabel.set(webhookListener.label, webhookListener)
    }
  }

  return {byLabel, duplicateLabels}
}

export type ImportContext = {
  dryRun: boolean
  duplicateExistingLabels: Set<string>
  duplicateImportLabels: Set<string>
  existingByLabel: Map<string, WebhookListener>
  hubId: string
  replace: boolean
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Build the security update input for an existing webhook. When the HMAC
 * `secret` is still the write-only placeholder inserted by `export` (rather
 * than a real secret provided by the user), it is omitted from the update so
 * the webhook's existing secret is left unchanged instead of being overwritten
 * with the literal placeholder string.
 */
function toUpdateSecurity(security: CreateWebhookListenerSecurity): UpdateWebhookListenerSecurity {
  if (security.type === 'none') {
    return {type: 'none'}
  }

  const {algorithm, encoding, header, secret} = security

  return {
    algorithm,
    encoding,
    header,
    type: 'hmac',
    ...(isPlaceholderSecret(secret) ? {} : {secret}),
  }
}

/**
 * Import a single webhook, matching it against the existing webhooks by
 * label. A webhook is ignored when its label appears more than once in the
 * import data or in the hub's existing webhooks, because the match is
 * ambiguous. Otherwise, when a webhook with the same label exists it is
 * updated (only when `replace` is set, otherwise it is skipped); when none
 * exists it is created. Creating a webhook with a still-placeholder HMAC
 * secret fails, since a real secret is required. When `dryRun` is set the
 * outcome is computed without calling the API.
 */
export async function importWebhookListener(context: ImportContext, webhook: ImportWebhook): Promise<ImportResult> {
  const {dryRun, duplicateExistingLabels, duplicateImportLabels, existingByLabel, hubId, replace, token} = context

  if (duplicateImportLabels.has(webhook.label)) {
    return {action: 'skipped', reason: 'duplicate-import', webhook}
  }

  if (duplicateExistingLabels.has(webhook.label)) {
    return {action: 'skipped', reason: 'duplicate-existing', webhook}
  }

  const existing = existingByLabel.get(webhook.label)

  if (existing && !replace) {
    return {action: 'skipped', reason: 'exists', webhook}
  }

  try {
    if (existing) {
      if (dryRun) {
        return {action: 'updated', webhook}
      }

      await updateWebhookListener(token, {
        id: existing.id,
        label: webhook.label,
        schema: webhook.schema,
        security: toUpdateSecurity(webhook.security),
      })
      return {action: 'updated', webhook}
    }

    if (webhook.security.type === 'hmac' && isPlaceholderSecret(webhook.security.secret)) {
      return {
        action: 'failed',
        error: 'The HMAC secret is still the export placeholder — provide a real secret before importing',
        webhook,
      }
    }

    if (dryRun) {
      return {action: 'created', webhook}
    }

    await createWebhookListener(token, {
      cmsHubId: hubId,
      label: webhook.label,
      schema: webhook.schema,
      security: webhook.security,
    })
    return {action: 'created', webhook}
  } catch (error) {
    return {action: 'failed', error: error instanceof Error ? error.message : String(error), webhook}
  }
}
