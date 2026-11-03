import {createHmac} from 'node:crypto'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {PayloadItem, PayloadSource} from '../../../../lib/payload-source.js'
import type {WebhookListener} from '../../../../types/webhooks.js'

import {fetchWebhookListener} from '../../../webhooks/get/get.service.js'
import {CORRELATION_ID_FIELD, resolveWebhookTarget, triggerPayloads, type WebhookTarget} from './webhooks.service.js'

vi.mock('../../../webhooks/get/get.service.js', () => ({fetchWebhookListener: vi.fn()}))

const fetchWebhookListenerMock = vi.mocked(fetchWebhookListener)

const listener: WebhookListener = {
  cmsHub: {id: 'hub-1'},
  createdDate: '',
  id: 'webhook-1',
  label: 'Orders',
  organization: {id: 'org-1'},
  schema: '{}',
  security: {type: 'none'},
  updatedDate: '',
  url: 'https://hooks.example.com/1',
}

const profile = {
  hubId: 'hub-1',
  name: 'dev',
  token: 'token',
  webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10, secret: 'shh'}},
}

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>

const missingWebhook = undefined as undefined | WebhookListener

function sourceOf(items: PayloadItem[]): PayloadSource {
  return {
    async *items() {
      yield* items
    },
    total: items.length,
  }
}

function response(status: number, text = ''): Response {
  return new Response(text, {status})
}

const target: WebhookTarget = {
  limitPerHour: 100,
  name: 'orders',
  security: {type: 'none'},
  url: 'https://hooks.example.com/1',
}

function arrange(responses: Array<Error | Response>) {
  const queue = [...responses]
  const fetchMock = vi.fn(async () => {
    const next = queue.shift() ?? response(202)
    if (next instanceof Error) throw next
    return next
  })
  const sleeps: number[] = []
  const throttle = vi.fn(async (_onWait?: (waitMs: number) => void) => {})
  const options = {
    fetch: fetchMock as unknown as typeof fetch,
    // Stubbed so the other tests never wait on the hourly limit; it is covered by its own tests below.
    limiter: {throttle},
    random: () => 0.5,
    async sleep(ms: number) {
      sleeps.push(ms)
    },
  }
  return {fetchMock, options, sleeps, throttle}
}

function arrangeTracker(expired: string[] = []) {
  let active = 0
  const tracked: Array<{correlationId: string; ref: string}> = []
  const tracker = {
    activeCount: () => active,
    expireStale: vi.fn((_timeoutMs: number) => expired),
    // Each refresh finds one run has finished.
    refresh: vi.fn(async () => {
      active = Math.max(0, active - 1)
    }),
    track: vi.fn((correlationId: string, ref: string) => {
      tracked.push({correlationId, ref})
      active++
    }),
  }

  return {tracked, tracker}
}

const twoPayloads = () =>
  sourceOf([
    {payload: {}, ref: 'line 1'},
    {payload: {}, ref: 'line 2'},
  ])

describe('webhooks service', () => {
  describe('resolveWebhookTarget', () => {
    beforeEach(() => {
      fetchWebhookListenerMock.mockReset()
      fetchWebhookListenerMock.mockResolvedValue(listener)
    })

    it('resolves a saved webhook by name or by id', async () => {
      const byName = await resolveWebhookTarget(profile, 'orders')
      const byId = await resolveWebhookTarget(profile, 'webhook-1')

      expect(byName).toEqual({
        limitPerHour: 100,
        name: 'orders',
        secret: 'shh',
        security: {type: 'none'},
        url: listener.url,
      })
      expect(byId).toEqual(byName)
    })

    it('rejects an unknown saved webhook', async () => {
      await expect(resolveWebhookTarget(profile, 'nope')).rejects.toThrow('No saved webhook "nope" in profile "dev"')
    })

    it('rejects a saved webhook with an unusable hourly limit', async () => {
      const zeroLimit = {...profile, webhooks: {orders: {id: 'webhook-1', limitPerHour: 0, maxConcurrency: 10}}}

      await expect(resolveWebhookTarget(zeroLimit, 'orders')).rejects.toThrow('invalid hourly limit of 0')
    })

    it('rejects a webhook that no longer exists', async () => {
      fetchWebhookListenerMock.mockResolvedValue(missingWebhook)

      await expect(resolveWebhookTarget(profile, 'orders')).rejects.toThrow('No webhook found with id "webhook-1"')
    })

    it('rejects a webhook on a different hub', async () => {
      fetchWebhookListenerMock.mockResolvedValue({...listener, cmsHub: {id: 'other'}})

      await expect(resolveWebhookTarget(profile, 'orders')).rejects.toThrow('does not belong to the hub')
    })

    it('rejects a webhook without a URL', async () => {
      fetchWebhookListenerMock.mockResolvedValue({...listener, url: null})

      await expect(resolveWebhookTarget(profile, 'orders')).rejects.toThrow('has no URL')
    })

    it('rejects an HMAC webhook with no saved secret', async () => {
      fetchWebhookListenerMock.mockResolvedValue({
        ...listener,
        security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'BASE64', header: 'x-sig', type: 'hmac'},
      })
      const withoutSecret = {...profile, webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}}}

      await expect(resolveWebhookTarget(withoutSecret, 'orders')).rejects.toThrow('requires a signing secret')
    })
  })

  describe('triggerPayloads', () => {
    it('posts each payload as-is with a correlation id', async () => {
      const {fetchMock, options} = arrange([])

      const summary = await triggerPayloads(target, sourceOf([{payload: {a: 1}, ref: 'line 1'}]), options)

      expect(summary).toMatchObject({failed: 0, rateLimited: 0, retried: 0, succeeded: 1})
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, FetchInit]
      expect(url).toBe(target.url)
      expect(init.method).toBe('POST')
      expect(init.headers).toEqual({'content-type': 'application/json'})
      expect(JSON.parse(init.body as string)).toEqual({a: 1, [CORRELATION_ID_FIELD]: expect.any(String)})
    })

    it('signs the body after the correlation id is injected', async () => {
      const {fetchMock, options} = arrange([])
      const signed: WebhookTarget = {
        ...target,
        secret: 'shh',
        security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'HEX', header: 'x-sig', type: 'hmac'},
      }

      await triggerPayloads(signed, sourceOf([{payload: {a: 1}, ref: 'line 1'}]), options)

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, FetchInit]
      const expected = `sha256=${createHmac('sha256', 'shh')
        .update(init.body as string)
        .digest('hex')}`
      expect((init.headers as Record<string, string>)['x-sig']).toBe(expected)
    })

    it('does not sign when the webhook has no security', async () => {
      const {fetchMock, options} = arrange([])

      await triggerPayloads({...target, secret: 'shh'}, sourceOf([{payload: {}, ref: 'line 1'}]), options)

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, FetchInit]
      expect(Object.keys(init.headers as object)).toEqual(['content-type'])
    })

    it('reports invalid items as failures without sending them and carries on', async () => {
      const {fetchMock, options} = arrange([])
      const failures: unknown[] = []

      const summary = await triggerPayloads(
        target,
        sourceOf([
          {error: 'Invalid JSON', ref: 'line 1'},
          {payload: {a: 1}, ref: 'line 2'},
        ]),
        {...options, onFailure: (failure) => failures.push(failure)},
      )

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(summary).toMatchObject({failed: 1, succeeded: 1})
      expect(failures).toEqual([{message: 'Invalid JSON', ref: 'line 1'}])
    })

    it('fails a 4xx immediately, recording the response', async () => {
      const {fetchMock, options, sleeps} = arrange([response(400, 'bad payload')])
      const failures: unknown[] = []

      const summary = await triggerPayloads(target, sourceOf([{payload: {}, ref: 'a.json'}]), {
        ...options,
        onFailure: (failure) => failures.push(failure),
      })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(sleeps).toEqual([])
      expect(summary).toMatchObject({failed: 1, retried: 0, succeeded: 0})
      expect(failures).toEqual([{message: 'bad payload', ref: 'a.json', status: 400}])
    })

    it('retries 5xx and network errors with exponential backoff until they succeed', async () => {
      const {fetchMock, options, sleeps} = arrange([response(503), new Error('socket hang up'), response(500)])

      const summary = await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), options)

      expect(fetchMock).toHaveBeenCalledTimes(4)
      expect(sleeps).toEqual([1000, 2000, 4000])
      expect(summary).toMatchObject({failed: 0, retried: 3, succeeded: 1})
    })

    it('fails an item once its retries are used up and continues with the next', async () => {
      const {fetchMock, options} = arrange([response(500), response(500), response(500), response(500, 'boom')])

      const summary = await triggerPayloads(
        target,
        sourceOf([
          {payload: {}, ref: 'line 1'},
          {payload: {}, ref: 'line 2'},
        ]),
        options,
      )

      expect(fetchMock).toHaveBeenCalledTimes(5)
      expect(summary).toMatchObject({failed: 1, retried: 3, succeeded: 1})
    })

    it('backs off on 429 without using retries, growing the wait and capping it', async () => {
      const {fetchMock, options, sleeps} = arrange([response(429), response(429), response(429), response(429)])
      const waits: number[] = []

      const summary = await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), {
        ...options,
        maxRetries: 0,
        onRateLimited: (waitMs) => waits.push(waitMs),
        rateLimitBaseMs: 1000,
        rateLimitMaxMs: 5000,
      })

      expect(fetchMock).toHaveBeenCalledTimes(5)
      expect(sleeps).toEqual([1000, 2000, 4000, 5000])
      expect(waits).toEqual(sleeps)
      expect(summary).toMatchObject({failed: 0, pausedMs: 12_000, rateLimited: 4, retried: 0, succeeded: 1})
    })

    it('restarts the 429 backoff after a request succeeds', async () => {
      const {options, sleeps} = arrange([response(429), response(429), response(202), response(429)])

      await triggerPayloads(
        target,
        sourceOf([
          {payload: {}, ref: 'line 1'},
          {payload: {}, ref: 'line 2'},
        ]),
        {...options, rateLimitBaseMs: 1000},
      )

      expect(sleeps).toEqual([1000, 2000, 1000])
    })

    it('applies jitter to the 429 wait', async () => {
      const {options, sleeps} = arrange([response(429)])

      await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), {
        ...options,
        random: () => 1,
        rateLimitBaseMs: 1000,
      })

      expect(sleeps).toEqual([1200])
    })

    it('takes an hourly slot before every attempt, including retries and 429 retries', async () => {
      const {fetchMock, options, throttle} = arrange([response(500), response(429)])

      await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), options)

      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(throttle).toHaveBeenCalledTimes(3)
    })

    it('does not send while waiting for an hourly slot, and reports and counts the wait', async () => {
      const {fetchMock, options, throttle} = arrange([])
      const order: string[] = []
      const waits: number[] = []
      throttle.mockImplementation(async (onWait) => {
        onWait?.(5000)
        order.push('acquired')
      })
      fetchMock.mockImplementation(async () => {
        order.push('sent')
        return response(202)
      })

      const summary = await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), {
        ...options,
        onHourlyLimit: (waitMs) => waits.push(waitMs),
      })

      expect(order).toEqual(['acquired', 'sent'])
      expect(waits).toEqual([5000])
      expect(summary.pausedMs).toBe(5000)
    })

    it('holds requests beyond limitPerHour until the oldest leaves the rolling hour', async () => {
      const {fetchMock, options, sleeps} = arrange([])
      let clock = 1_000_000
      const waits: number[] = []

      const summary = await triggerPayloads(
        {...target, limitPerHour: 2},
        sourceOf([
          {payload: {}, ref: 'line 1'},
          {payload: {}, ref: 'line 2'},
          {payload: {}, ref: 'line 3'},
        ]),
        {
          ...options,
          // Falls back to the real in-memory limiter.
          limiter: undefined,
          now: () => clock,
          onHourlyLimit: (waitMs) => waits.push(waitMs),
          async sleep(ms) {
            sleeps.push(ms)
            clock += ms
          },
        },
      )

      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(waits).toEqual([3_600_000])
      expect(sleeps).toEqual([3_600_000])
      expect(summary).toMatchObject({failed: 0, pausedMs: 3_600_000, succeeded: 3})
    })

    it('does not take a slot for an invalid item that is never sent', async () => {
      const {options, throttle} = arrange([])

      await triggerPayloads(target, sourceOf([{error: 'Invalid JSON', ref: 'line 1'}]), options)

      expect(throttle).not.toHaveBeenCalled()
    })

    it('reports progress after every item', async () => {
      const {options} = arrange([])
      const progress: number[] = []

      await triggerPayloads(
        target,
        sourceOf([
          {payload: {}, ref: 'line 1'},
          {payload: {}, ref: 'line 2'},
        ]),
        {...options, onProgress: (summary) => progress.push(summary.succeeded)},
      )

      expect(progress).toEqual([1, 2])
    })

    describe('concurrency', () => {
      it('holds the next webhook until a run finishes once the limit is reached', async () => {
        const {fetchMock, options, sleeps} = arrange([])
        const {tracker} = arrangeTracker()
        const limitStatuses: unknown[] = []

        await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 1, matchTimeoutMs: 600_000, tracker},
          onConcurrencyLimit: (status) => limitStatuses.push(status),
        })

        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(tracker.refresh).toHaveBeenCalledTimes(1)
        expect(sleeps).toEqual([5000])
        expect(limitStatuses).toEqual([{active: 1, limit: 1}])
      })

      it('does not wait while below the limit', async () => {
        const {fetchMock, options, sleeps} = arrange([])
        const {tracker} = arrangeTracker()

        await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 2, matchTimeoutMs: 600_000, tracker},
        })

        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(tracker.refresh).not.toHaveBeenCalled()
        expect(sleeps).toEqual([])
      })

      it('tracks each accepted webhook by the correlation id it was sent with', async () => {
        const {fetchMock, options} = arrange([])
        const {tracked, tracker} = arrangeTracker()

        await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), {
          ...options,
          concurrency: {limit: 5, matchTimeoutMs: 600_000, tracker},
        })

        const [, init] = fetchMock.mock.calls[0] as unknown as [string, FetchInit]
        const sent = JSON.parse(init.body as string) as Record<string, string>
        expect(tracked).toEqual([{correlationId: sent[CORRELATION_ID_FIELD], ref: 'line 1'}])
      })

      it('does not track a webhook that failed to send', async () => {
        const {options} = arrange([response(400, 'bad payload')])
        const {tracker} = arrangeTracker()

        await triggerPayloads(target, sourceOf([{payload: {}, ref: 'line 1'}]), {
          ...options,
          concurrency: {limit: 5, matchTimeoutMs: 600_000, tracker},
        })

        expect(tracker.track).not.toHaveBeenCalled()
      })

      it('counts a webhook that never produces a run as failed, once, and frees its slot', async () => {
        const {options} = arrange([])
        const {tracker} = arrangeTracker(['line 1'])
        const failures: unknown[] = []

        const summary = await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 1, matchTimeoutMs: 600_000, tracker},
          onFailure: (failure) => failures.push(failure),
        })

        expect(tracker.expireStale).toHaveBeenCalledWith(600_000)
        expect(summary).toMatchObject({failed: 1, succeeded: 1})
        expect(failures).toEqual([{message: 'No run was found for this webhook within 10 minute(s)', ref: 'line 1'}])
      })

      it('polls at the configured interval', async () => {
        const {options, sleeps} = arrange([])
        const {tracker} = arrangeTracker()

        await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 1, matchTimeoutMs: 600_000, pollIntervalMs: 250, tracker},
        })

        expect(sleeps).toEqual([250])
      })
    })
  })
})
