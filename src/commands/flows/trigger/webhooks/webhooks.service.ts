import {randomUUID} from 'node:crypto'

import type {Profile} from '../../../../lib/credentials.js'
import type {PayloadSource} from '../../../../lib/payload-source.js'
import type {WebhookListenerSecurity} from '../../../../types/webhooks.js'

import {UserInputError} from '../../../../lib/user-input-error.js'
import {signBody} from '../../../../lib/webhook-signature.js'
import {fetchWebhookListener} from '../../../webhooks/get/get.service.js'

/** Field injected into every payload so the resulting flow run can be matched back to its source record. */
export const CORRELATION_ID_FIELD = 'amp:flow-cli:id'

const REQUEST_TIMEOUT_MS = 30_000
const MAX_RETRIES = 3
const RETRY_BASE_MS = 1000
const RATE_LIMIT_BASE_MS = 30_000
const RATE_LIMIT_MAX_MS = 15 * 60_000
const RATE_LIMIT_JITTER = 0.2
const MAX_ERROR_BODY_LENGTH = 500

export type WebhookTarget = {
  name: string
  secret?: string
  security: WebhookListenerSecurity
  url: string
}

export type TriggerFailure = {
  message: string
  ref: string
  status?: number
}

export type TriggerSummary = {
  elapsedMs: number
  failed: number
  pausedMs: number
  rateLimited: number
  retried: number
  succeeded: number
}

export type TriggerOptions = {
  fetch?: typeof fetch
  maxRetries?: number
  now?: () => number
  onFailure?: (failure: TriggerFailure) => void
  onProgress?: (summary: TriggerSummary) => void
  onRateLimited?: (waitMs: number) => void
  random?: () => number
  rateLimitBaseMs?: number
  rateLimitMaxMs?: number
  sleep?: (ms: number) => Promise<void>
}

export async function resolveWebhookTarget(
  profile: Pick<Profile, 'token' | 'webhooks'> & {hubId: string; name: string},
  webhookName: string,
): Promise<WebhookTarget> {
  const saved = profile.webhooks ?? {}
  const entry =
    Object.entries(saved).find(([name]) => name === webhookName) ??
    Object.entries(saved).find(([, webhook]) => webhook.id === webhookName)

  if (entry === undefined) {
    throw new UserInputError(
      `No saved webhook "${webhookName}" in profile "${profile.name}". Add one with "workforce profiles webhooks add".`,
    )
  }

  const [name, {id, secret}] = entry
  const listener = await fetchWebhookListener(profile.token, id)

  if (listener === undefined) {
    throw new UserInputError(`No webhook found with id "${id}"`)
  }

  if (listener.cmsHub.id !== profile.hubId) {
    throw new UserInputError(`Webhook "${id}" does not belong to the hub assigned to profile "${profile.name}"`)
  }

  if (listener.url === null) {
    throw new UserInputError(`Webhook "${name}" has no URL to send payloads to`)
  }

  if (listener.security.type === 'hmac' && secret === undefined) {
    throw new UserInputError(
      `Webhook "${name}" requires a signing secret but none is saved. Remove it and add it again with "workforce profiles webhooks add".`,
    )
  }

  return {name, secret, security: listener.security, url: listener.url}
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

async function readErrorBody(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  return (text.trim() || response.statusText).slice(0, MAX_ERROR_BODY_LENGTH)
}

/** Send each payload to the webhook one at a time, backing off on 429s and retrying transient failures. */
export async function triggerPayloads(
  target: WebhookTarget,
  source: PayloadSource,
  options: TriggerOptions = {},
): Promise<TriggerSummary> {
  const fetchFn = options.fetch ?? fetch
  const maxRetries = options.maxRetries ?? MAX_RETRIES
  const now = options.now ?? Date.now
  const random = options.random ?? Math.random
  const rateLimitBaseMs = options.rateLimitBaseMs ?? RATE_LIMIT_BASE_MS
  const rateLimitMaxMs = options.rateLimitMaxMs ?? RATE_LIMIT_MAX_MS
  const sleep = options.sleep ?? defaultSleep

  const startedAt = now()
  const counts = {failed: 0, pausedMs: 0, rateLimited: 0, retried: 0, succeeded: 0}
  const summary = (): TriggerSummary => ({...counts, elapsedMs: now() - startedAt})

  // Consecutive 429s drive the backoff; any accepted request resets it.
  let rateLimitStep = 0

  /**
   * Pause before retrying a request the webhook rejected with 429. Sending is sequential, so this stops all sending.
   * The webhook doesn't say when its limit resets, so the wait is a guess: 30s doubling per consecutive 429 up to a 15 minute cap.
   * Jitter (±20%) stops repeated runs retrying in lockstep; the cap is applied last so the wait never exceeds it.
   * Every 429 is counted and its wait added to the paused time for the summary.
   */
  const waitOutRateLimit = async (): Promise<void> => {
    const jitter = 1 + (random() * 2 - 1) * RATE_LIMIT_JITTER
    const waitMs = Math.min(rateLimitMaxMs, rateLimitBaseMs * 2 ** rateLimitStep * jitter)
    rateLimitStep++
    counts.rateLimited++
    counts.pausedMs += waitMs
    options.onRateLimited?.(waitMs)
    await sleep(waitMs)
  }

  const send = async (
    ref: string,
    body: string,
    headers: Record<string, string>,
  ): Promise<TriggerFailure | undefined> => {
    let failedAttempts = 0

    for (;;) {
      let status: number | undefined
      let message: string

      try {
        // eslint-disable-next-line no-await-in-loop
        const response = await fetchFn(target.url, {
          body,
          headers,
          method: 'POST',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        status = response.status

        if (response.ok) {
          rateLimitStep = 0
          return undefined
        }

        // eslint-disable-next-line no-await-in-loop
        message = await readErrorBody(response)
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }

      if (status === 429) {
        // eslint-disable-next-line no-await-in-loop
        await waitOutRateLimit()
        continue
      }

      const retryable = status === undefined || status >= 500
      if (!retryable || failedAttempts >= maxRetries) {
        return {message, ref, status}
      }

      counts.retried++
      // eslint-disable-next-line no-await-in-loop
      await sleep(RETRY_BASE_MS * 2 ** failedAttempts)
      failedAttempts++
    }
  }

  for await (const item of source.items()) {
    let failure: TriggerFailure | undefined

    if ('error' in item) {
      failure = {message: item.error, ref: item.ref}
    } else {
      // Signed after injecting the correlation id so the signature covers the exact bytes sent.
      const body = JSON.stringify({...item.payload, [CORRELATION_ID_FIELD]: randomUUID()})
      const headers: Record<string, string> = {'content-type': 'application/json'}

      if (target.security.type === 'hmac' && target.secret !== undefined) {
        const {header, value} = signBody(body, target.secret, target.security)
        headers[header] = value
      }

      failure = await send(item.ref, body, headers)
    }

    if (failure === undefined) {
      counts.succeeded++
    } else {
      counts.failed++
      options.onFailure?.(failure)
    }

    options.onProgress?.(summary())
  }

  return summary()
}
