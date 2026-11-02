import {randomUUID} from 'node:crypto'

import type {Profile} from '../../../../lib/credentials.js'
import type {PayloadSource} from '../../../../lib/payload-source.js'
import type {RateLimiter} from '../../../../lib/rate-limiter.js'
import type {WebhookListenerSecurity} from '../../../../types/webhooks.js'
import type {RunOutputs} from './webhooks.output.service.js'
import type {RunStore} from './webhooks.state.service.js'
import type {RunTracker, RunUpdate} from './webhooks.tracker.service.js'

import {createRateLimiter} from '../../../../lib/rate-limiter.js'
import {UserInputError} from '../../../../lib/user-input-error.js'
import {signBody} from '../../../../lib/webhook-signature.js'
import {fetchWebhookListener} from '../../../webhooks/get/get.service.js'
import {TERMINAL_RUN_STATUSES} from './webhooks.run-status.service.js'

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
const FAILED_RUN_STATUSES = new Set(['ABORTED', 'EXPIRED', 'FAILED'])

export type WebhookTarget = {
  id: string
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
  /** Output records written for runs that completed during this session. */
  outputsCollected: number
  /** Completed runs with no output to collect, including those whose events could not be read. */
  outputsMissing: number
  pausedMs: number
  rateLimited: number
  retried: number
  /** Webhooks the hub accepted for items this run started; re-sends of items from earlier runs are not counted. */
  sent: number
  succeeded: number
}

export type TriggerOptions = {
  /** When set, no webhook is sent while `limit` runs are still active, and each sent webhook is matched to its run. */
  concurrency?: {
    limit: number
    matchTimeoutMs: number
    pollIntervalMs?: number
    tracker: RunTracker
    /** Keep polling after the last webhook is sent until every run it started has finished. */
    waitForRuns?: boolean
  }
  /** Does everything except send the webhook: the hourly limit, the request and the wait for runs are skipped. */
  dryRun?: boolean
  fetch?: typeof fetch
  /** Overrides the hourly limiter, which is otherwise created from the webhook's `limitPerHour`. */
  limiter?: Pick<RateLimiter, 'throttle'>
  maxRetries?: number
  now?: () => number
  onFailure?: (failure: TriggerFailure) => void
  /** Called with the wait before sending pauses because the webhook's hourly allowance is used up. */
  onHourlyLimit?: (waitMs: number) => void
  /** Called when a sent webhook is first matched to the flow run it started, with the run's status at that point. */
  onMatched?: (ref: string, runId: string, status: string) => void
  /** Called when the output of completed runs could not be read. The runs still complete. */
  onOutputError?: (message: string) => void
  /** Called with the wait before the next poll for runs starts, and with no wait once polling stops. */
  onPollScheduled?: (delayMs?: number) => void
  onProgress?: (summary: TriggerSummary) => void
  onRateLimited?: (waitMs: number) => void
  /** Called for every update of a run this command is tracking, after `onMatched` when it is the first. */
  onRunStatus?: (update: {finished: boolean; runId: string; status: string}) => void
  /** Called once the hub has accepted a payload, or, in a dry run, for each payload that would be sent. */
  onSent?: (ref: string) => void
  /** Collects the output of each run that completes, before its item is marked completed. Not used in a dry run. */
  outputs?: RunOutputs
  random?: () => number
  rateLimitBaseMs?: number
  rateLimitMaxMs?: number
  sleep?: (ms: number) => Promise<void>
  /** Records every item's progress so an interrupted run can be resumed; its in-progress items are checked first. */
  state?: RunStore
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

  return {id, limitPerHour, name, secret, security: listener.security, url: listener.url}
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/** A resumed run starts from the totals of the earlier sessions, so progress counts the whole run. */
function startingCounts(state: RunStore | undefined): {failed: number; succeeded: number} {
  if (state === undefined) {
    return {failed: 0, succeeded: 0}
  }

  const {completed, failed, inProgress} = state.counts()
  return {failed, succeeded: completed + inProgress}
}

async function readErrorBody(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  return (text.trim() || response.statusText).slice(0, MAX_ERROR_BODY_LENGTH)
}

function signatureRejectedMessage(webhookName: string): string {
  return `Workforce rejected the signature (401 Unauthorized): the secret saved for webhook "${webhookName}" in the profile does not match the secret configured in Workforce. Remove it and add it again with "workforce profiles webhooks add".`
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
  const {state} = options
  const tracker = options.concurrency?.tracker
  const counts = {...startingCounts(state), outputsCollected: 0, outputsMissing: 0, pausedMs: 0, rateLimited: 0, retried: 0, sent: 0}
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

  /** `alreadyCounted` is for an item the hub accepted, which was counted as succeeded and is moved across. */
  const recordFailure = async (
    failure: TriggerFailure,
    alreadyCounted = false,
    patch: {runId?: string; runStatus?: string} = {},
  ): Promise<void> => {
    if (alreadyCounted) {
      counts.succeeded--
    }

    counts.failed++
    await state?.fail(failure.ref, {message: failure.message, status: failure.status}, patch)
    options.onFailure?.(failure)
  }

  /** Written before the items complete, so a crash in between collects again on resume rather than losing output. */
  const collectOutputs = async (updates: RunUpdate[]): Promise<void> => {
    if (options.outputs === undefined || options.dryRun) {
      return
    }

    const runs = updates.flatMap(({ref, runId, status}) => {
      const correlationId = state?.getState(ref)?.correlationId
      return status === 'COMPLETE' && correlationId !== undefined ? [{correlationId, ref, runId}] : []
    })

    if (runs.length === 0) {
      return
    }

    const result = await options.outputs.collect(runs)
    counts.outputsCollected += result.collected
    counts.outputsMissing += result.missing

    if (result.error !== undefined) {
      options.onOutputError?.(result.error)
    }
  }

  const applyRunUpdates = async (updates: RunUpdate[]): Promise<void> => {
    await collectOutputs(updates)

    for (const {ref, runId, status} of updates) {
      const patch = {runId, runStatus: status}

      if (state?.getState(ref)?.runId === undefined) {
        options.onMatched?.(ref, runId, status)
      }

      options.onRunStatus?.({finished: TERMINAL_RUN_STATUSES.has(status), runId, status})

      if (status === 'COMPLETE') {
        // eslint-disable-next-line no-await-in-loop
        await state?.complete(ref, patch)
      } else if (FAILED_RUN_STATUSES.has(status)) {
        // eslint-disable-next-line no-await-in-loop
        await recordFailure({message: `Run ${runId} ended with status ${status}`, ref}, true, patch)
      } else {
        // eslint-disable-next-line no-await-in-loop
        await state?.update(ref, patch)
      }
    }
  }

  const pollRuns = async (): Promise<void> => {
    const {concurrency} = options
    if (concurrency === undefined) {
      return
    }

    await applyRunUpdates(await concurrency.tracker.refresh())

    for (const ref of concurrency.tracker.expireStale(concurrency.matchTimeoutMs)) {
      // eslint-disable-next-line no-await-in-loop
      await recordFailure(
        {
          message: `No run was found for this webhook within ${Math.round(concurrency.matchTimeoutMs / 60_000)} minute(s)`,
          ref,
        },
        true,
      )
    }

    options.onProgress?.(summary())
  }

  /**
   * Concurrency limit: runs started by this command that haven't finished must stay below `limit`, so sending
   * holds until one finishes. A webhook the hub accepts but that never produces a run is given up on after
   * `matchTimeoutMs`, otherwise it would hold its slot forever.
   */
  const waitUntilActiveBelow = async (threshold: number, countAsPaused: boolean): Promise<void> => {
    const {concurrency} = options
    if (concurrency === undefined || options.dryRun) {
      return
    }

    const pollIntervalMs = concurrency.pollIntervalMs ?? CONCURRENCY_POLL_MS
    const waitStartedAt = now()

    while (concurrency.tracker.activeCount() >= threshold) {
      options.onPollScheduled?.(pollIntervalMs)
      // eslint-disable-next-line no-await-in-loop
      await sleep(pollIntervalMs)
      // eslint-disable-next-line no-await-in-loop
      await pollRuns()
    }

    options.onPollScheduled?.()

    if (countAsPaused) {
      counts.pausedMs += now() - waitStartedAt
    }
  }

  const waitForFreeSlot = async (): Promise<void> => {
    await waitUntilActiveBelow(options.concurrency?.limit ?? 0, true)
  }

  const send = async (
    ref: string,
    body: string,
    headers: Record<string, string>,
  ): Promise<TriggerFailure | undefined> => {
    if (options.dryRun) {
      return undefined
    }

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

      if (status === 401 && target.security.type === 'hmac') {
        return {message: signatureRejectedMessage(target.name), ref, status}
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

  /** Sends with the given correlation id, and starts tracking the run it should create once the hub accepts it. */
  const deliver = async (
    ref: string,
    payload: Record<string, unknown>,
    correlationId: string,
  ): Promise<TriggerFailure | undefined> => {
    // Signed after injecting the correlation id so the signature covers the exact bytes sent.
    const body = JSON.stringify({...payload, [CORRELATION_ID_FIELD]: correlationId})
    const headers: Record<string, string> = {'content-type': 'application/json'}

    if (target.security.type === 'hmac' && target.secret !== undefined) {
      const {header, value} = signBody(body, target.secret, target.security)
      headers[header] = value
    }

    const failure = await send(ref, body, headers)

    if (failure === undefined) {
      await state?.update(ref, {sentAt: new Date(now()).toISOString()})
      // Nothing was sent in a dry run, so there is no run to look for.
      if (!options.dryRun) {
        tracker?.track(correlationId, ref)
      }

      options.onSent?.(ref)
    }

    return failure
  }

  const resend = async (
    ref: string,
    correlationId: string,
    payloads: Awaited<ReturnType<RunStore['readPayloads']>>,
  ): Promise<TriggerFailure | undefined> => {
    const item = payloads.get(ref)
    if (item === undefined) {
      return {message: 'Payload not found', ref}
    }

    return 'error' in item ? {message: item.error, ref} : deliver(ref, item.payload, correlationId)
  }

  /**
   * Items left in progress by an earlier session are looked up by their correlation id before anything is sent.
   * One whose request may never have reached the hub (no `sentAt`) is only sent again when no run turns up, and
   * with the same correlation id so a later resume can still match it.
   */
  const reconcileInProgress = async (): Promise<void> => {
    if (state === undefined || tracker === undefined) {
      return
    }

    const unsent = state.inProgress().filter((item) => item.sentAt === undefined && item.runId === undefined)

    for (const item of state.inProgress()) {
      tracker.track(item.correlationId, item.ref, {
        runId: item.runId,
        since: Date.parse(item.sentAt ?? item.beganAt),
        status: item.runStatus,
      })
    }

    if (unsent.length === 0) {
      return
    }

    await applyRunUpdates(await tracker.refresh())
    const missing = unsent.filter((item) => state.getState(item.ref)?.runId === undefined)
    const payloads = await state.readPayloads(missing.map((item) => item.ref))

    for (const {correlationId, ref} of missing) {
      tracker.untrack(correlationId)
      // eslint-disable-next-line no-await-in-loop
      const failure = await resend(ref, correlationId, payloads)

      if (failure !== undefined) {
        // eslint-disable-next-line no-await-in-loop
        await recordFailure(failure, true)
      }
    }
  }

  const sendNew = async (item: {payload: Record<string, unknown>; ref: string}): Promise<void> => {
    await waitForFreeSlot()

    const correlationId = randomUUID()
    await state?.begin(item.ref, correlationId)
    const failure = await deliver(item.ref, item.payload, correlationId)

    if (failure === undefined) {
      counts.succeeded++
      counts.sent++
    } else {
      await recordFailure(failure)
    }
  }

  await reconcileInProgress()

  for await (const item of source.items()) {
    await ('error' in item ? recordFailure({message: item.error, ref: item.ref}) : sendNew(item))
    options.onProgress?.(summary())
  }

  if (options.dryRun) {
    // Nothing was sent, so rather than wait for runs, look once at where the earlier session's items stand.
    await pollRuns()
  } else if (options.concurrency?.waitForRuns) {
    await waitUntilActiveBelow(1, false)
  }

  return summary()
}
