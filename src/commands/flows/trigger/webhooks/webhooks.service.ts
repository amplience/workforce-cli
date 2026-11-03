import {randomUUID} from 'node:crypto'

import type {Profile} from '../../../../lib/credentials.js'
import type {PayloadSource} from '../../../../lib/payload-source.js'
import type {RateLimiter} from '../../../../lib/rate-limiter.js'
import type {WebhookListenerSecurity} from '../../../../types/webhooks.js'
import type {RunTracker} from './webhooks.tracker.service.js'

import {createRateLimiter} from '../../../../lib/rate-limiter.js'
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
const HOUR_MS = 60 * 60_000
const CONCURRENCY_POLL_MS = 5000

export type WebhookTarget = {
  limitPerHour: number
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
  /** When set, no webhook is sent while `limit` runs are still active, and each sent webhook is matched to its run. */
  concurrency?: {
    limit: number
    matchTimeoutMs: number
    pollIntervalMs?: number
    tracker: RunTracker
  }
  fetch?: typeof fetch
  /** Overrides the hourly limiter, which is otherwise created from the webhook's `limitPerHour`. */
  limiter?: Pick<RateLimiter, 'throttle'>
  maxRetries?: number
  now?: () => number
  onConcurrencyLimit?: (status: {active: number; limit: number}) => void
  onFailure?: (failure: TriggerFailure) => void
  /** Called with the wait before sending pauses because the webhook's hourly allowance is used up. */
  onHourlyLimit?: (waitMs: number) => void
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

  const [name, {id, limitPerHour, secret}] = entry

  if (!Number.isInteger(limitPerHour) || limitPerHour < 1) {
    throw new UserInputError(`Webhook "${name}" has an invalid hourly limit of ${limitPerHour}`)
  }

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

  return {limitPerHour, name, secret, security: listener.security, url: listener.url}
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

async function readErrorBody(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  return (text.trim() || response.statusText).slice(0, MAX_ERROR_BODY_LENGTH)
}

/**
 * Send each payload to the webhook one at a time. Every request first takes a slot from the webhook's hourly
 * allowance, 429s are backed off, and transient failures are retried.
 */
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

  /**
   * Proactive limit: the webhook may be called at most `limitPerHour` times in any rolling 60 minutes. The count
   * lives in memory for this run only, so it neither sees nor shares requests made by other runs.
   * Each attempt below (retries and 429 retries included) takes a slot first. With no burst pacing, requests go
   * out immediately until the allowance is used, then the limiter holds the next one until the oldest request
   * leaves the window and reports that wait so it can be shown.
   */
  const limiter =
    options.limiter ?? createRateLimiter({maxRequests: target.limitPerHour, now, sleep, windowMs: HOUR_MS})

  const startedAt = now()
  const counts = {failed: 0, pausedMs: 0, rateLimited: 0, retried: 0, succeeded: 0}
  const summary = (): TriggerSummary => ({...counts, elapsedMs: now() - startedAt})

  // Consecutive 429s drive the backoff; any accepted request resets it.
  let rateLimitStep = 0

  /**
   * Reactive limit: the hourly limiter only knows about this run's requests, so other runs, other users, other
   * machines or the hub-wide invocation limit can still make the webhook answer 429. Sending is sequential, so
   * waiting here stops all sending before the same request is retried.
   * The webhook doesn't say when its limit resets, so the wait is a guess: 30s doubling per consecutive 429 up
   * to a 15 minute cap. Jitter (±20%) stops repeated runs retrying in lockstep; the cap is applied last so the
   * wait never exceeds it. Every 429 is counted and its wait added to the paused time for the summary.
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

  /**
   * Concurrency limit: runs started by this command that haven't finished must stay below `limit`, so sending
   * holds until one finishes. A webhook the hub accepts but that never produces a run is given up on after
   * `matchTimeoutMs`, otherwise it would hold its slot forever.
   */
  const waitForFreeSlot = async (): Promise<void> => {
    const {concurrency} = options
    if (concurrency === undefined) {
      return
    }

    const {limit, matchTimeoutMs, tracker} = concurrency
    const pollIntervalMs = concurrency.pollIntervalMs ?? CONCURRENCY_POLL_MS
    const waitStartedAt = now()

    while (tracker.activeCount() >= limit) {
      options.onConcurrencyLimit?.({active: tracker.activeCount(), limit})
      // eslint-disable-next-line no-await-in-loop
      await sleep(pollIntervalMs)
      // eslint-disable-next-line no-await-in-loop
      await tracker.refresh()

      for (const ref of tracker.expireStale(matchTimeoutMs)) {
        // It was counted as succeeded when the hub accepted it, so move it across rather than counting it twice.
        counts.succeeded--
        counts.failed++
        options.onFailure?.({
          message: `No run was found for this webhook within ${Math.round(matchTimeoutMs / 60_000)} minute(s)`,
          ref,
        })
      }
    }

    counts.pausedMs += now() - waitStartedAt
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

      // eslint-disable-next-line no-await-in-loop
      await limiter.throttle((waitMs) => {
        counts.pausedMs += waitMs
        options.onHourlyLimit?.(waitMs)
      })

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
      await waitForFreeSlot()

      const correlationId = randomUUID()
      // Signed after injecting the correlation id so the signature covers the exact bytes sent.
      const body = JSON.stringify({...item.payload, [CORRELATION_ID_FIELD]: correlationId})
      const headers: Record<string, string> = {'content-type': 'application/json'}

      if (target.security.type === 'hmac' && target.secret !== undefined) {
        const {header, value} = signBody(body, target.secret, target.security)
        headers[header] = value
      }

      failure = await send(item.ref, body, headers)

      if (failure === undefined) {
        options.concurrency?.tracker.track(correlationId, item.ref)
      }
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
