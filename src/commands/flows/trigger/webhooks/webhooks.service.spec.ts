import {createHmac} from 'node:crypto'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {PayloadItem, PayloadSource} from '../../../../lib/payload-source.js'
import type {WebhookListener} from '../../../../types/webhooks.js'
import type {CompletedRun, RunOutputs} from './webhooks.output.service.js'
import type {CreateRunOptions} from './webhooks.state.service.js'
import type {RunTracker, RunUpdate} from './webhooks.tracker.service.js'

import {fetchWebhookListener} from '../../../webhooks/get/get.service.js'
import {CORRELATION_ID_FIELD, resolveWebhookTarget, triggerPayloads, type WebhookTarget} from './webhooks.service.js'
import {createRun, findRun} from './webhooks.state.service.js'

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
  id: 'webhook-1',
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
    refresh: vi.fn(async (): Promise<RunUpdate[]> => {
      active = Math.max(0, active - 1)
      return []
    }),
    track: vi.fn((correlationId: string, ref: string) => {
      tracked.push({correlationId, ref})
      active++
    }),
    untrack: vi.fn((_correlationId: string) => true),
  }

  return {tracked, tracker}
}

const twoPayloads = () =>
  sourceOf([
    {payload: {}, ref: 'line 1'},
    {payload: {}, ref: 'line 2'},
  ])

const TERMINAL = new Set(['ABORTED', 'COMPLETE', 'EXPIRED', 'FAILED', 'PAUSED'])
/** A tracker whose runs are decided by the test: each refresh returns the next scripted batch of updates. */
function scriptedTracker(...script: RunUpdate[][]) {
  const waiting = new Map<string, string>()
  const active = new Set<string>()
  const tracker = {
    activeCount: () => waiting.size + active.size,
    expireStale: vi.fn((_timeoutMs: number) => [] as string[]),
    refresh: vi.fn(async () => {
      const updates = script.shift() ?? []
      for (const {ref, status} of updates) {
        for (const [correlationId, waitingRef] of waiting) {
          if (waitingRef === ref) waiting.delete(correlationId)
        }

        if (TERMINAL.has(status)) active.delete(ref)
        else active.add(ref)
      }

      return updates
    }),
    track: vi.fn((correlationId: string, ref: string, resume?: {runId?: string}) => {
      if (resume?.runId === undefined) waiting.set(correlationId, ref)
      else active.add(ref)
    }),
    untrack: vi.fn((correlationId: string) => waiting.delete(correlationId)),
  }
  return tracker satisfies RunTracker
}

const concurrencyFor = (tracker: RunTracker) => ({
  limit: 5,
  matchTimeoutMs: 600_000,
  pollIntervalMs: 1,
  tracker,
  waitForRuns: true,
})

const bucket = (store: {dir: string}, name: string) => readFile(path.join(store.dir, name), 'utf8')

async function interruptedRun(runOptions: CreateRunOptions) {
  const first = await createRun(runOptions)
  for await (const item of first.source.items()) {
    await first.begin(item.ref, `id-${item.ref.replace(' ', '-')}`)
  }

  return first
}

const collecting = (collect: RunOutputs['collect']): RunOutputs => ({collect, path: ''})

const collectedBatches = (collect: {mock: {calls: Array<[CompletedRun[]]>}}, pick: (run: CompletedRun) => object | string) =>
  collect.mock.calls.map(([runs]) => runs.map((run) => pick(run)))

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
        id: 'webhook-1',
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

    it('explains a 401 from a signed webhook as a secret mismatch without retrying', async () => {
      const {fetchMock, options, sleeps} = arrange([response(401, 'Unauthorized')])
      const failures: unknown[] = []
      const signed: WebhookTarget = {
        ...target,
        secret: 'shh',
        security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'HEX', header: 'x-sig', type: 'hmac'},
      }

      await triggerPayloads(signed, sourceOf([{payload: {}, ref: 'a.json'}]), {
        ...options,
        onFailure: (failure) => failures.push(failure),
      })

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(sleeps).toEqual([])
      expect(failures).toEqual([
        {
          message: expect.stringContaining('does not match the secret configured in Workforce'),
          ref: 'a.json',
          status: 401,
        },
      ])
    })

    it('keeps the response body for a 401 from a webhook without security', async () => {
      const {options} = arrange([response(401, 'Unauthorized')])
      const failures: unknown[] = []

      await triggerPayloads(target, sourceOf([{payload: {}, ref: 'a.json'}]), {
        ...options,
        onFailure: (failure) => failures.push(failure),
      })

      expect(failures).toEqual([{message: 'Unauthorized', ref: 'a.json', status: 401}])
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

        await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 1, matchTimeoutMs: 600_000, tracker},
        })

        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(tracker.refresh).toHaveBeenCalledTimes(1)
        expect(sleeps).toEqual([5000])
      })

      it('reports the wait before each poll for runs, then that polling has stopped', async () => {
        const {options} = arrange([])
        const {tracker} = arrangeTracker()
        const onPollScheduled = vi.fn()

        await triggerPayloads(target, twoPayloads(), {
          ...options,
          concurrency: {limit: 1, matchTimeoutMs: 600_000, tracker},
          onPollScheduled,
        })

        expect(onPollScheduled.mock.calls).toEqual([[], [5000], []])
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

    describe('run state', () => {
      let dir: string
      let runOptions: CreateRunOptions

      beforeEach(async () => {
        dir = await mkdtemp(path.join(tmpdir(), 'trigger-service-'))
        const input = path.join(dir, 'data.jsonl')
        await writeFile(input, '{"id":1}\n{"id":2}\n')
        runOptions = {
          cliVersion: '1.2.3',
          inputPath: input,
          profile: 'dev',
          stateDir: path.join(dir, 'state'),
          webhook: 'orders',
          webhookId: 'webhook-1',
        }
      })

      afterEach(async () => {
        await rm(dir, {force: true, recursive: true})
      })

      it('keeps a sent item in progress until its run completes, then moves it to completed', async () => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        const tracker = scriptedTracker(
          [{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}],
          [
            {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
          ],
        )
        const summary = await triggerPayloads(target, store.source, {
          ...options,
          concurrency: concurrencyFor(tracker),
          state: store,
        })

        expect(summary).toMatchObject({failed: 0, succeeded: 2})
        expect(store.counts()).toEqual({completed: 2, failed: 0, inProgress: 0, pending: 0})
        expect(await bucket(store, 'completed.jsonl')).toBe('{"id":1}\n{"id":2}\n')
        expect(store.getState('line 1')).toMatchObject({runId: 'run-1', runStatus: 'COMPLETE', status: 'completed'})
      })

      it('reports an item once, when its webhook is first matched to a run', async () => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        const onMatched = vi.fn()
        const tracker = scriptedTracker(
          [{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}],
          [
            {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
          ],
        )

        await triggerPayloads(target, store.source, {
          ...options,
          concurrency: concurrencyFor(tracker),
          onMatched,
          state: store,
        })

        expect(onMatched.mock.calls).toEqual([
          ['line 1', 'run-1', 'RUNNING'],
          ['line 2', 'run-2', 'COMPLETE'],
        ])
      })

      it('reports every update of a run, and whether the run has finished', async () => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        const onRunStatus = vi.fn()
        const tracker = scriptedTracker(
          [{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}],
          [
            {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-2', status: 'FAILED'},
          ],
        )

        await triggerPayloads(target, store.source, {
          ...options,
          concurrency: concurrencyFor(tracker),
          onRunStatus,
          state: store,
        })

        expect(onRunStatus.mock.calls.map(([update]) => update)).toEqual([
          {finished: false, runId: 'run-1', status: 'RUNNING'},
          {finished: true, runId: 'run-1', status: 'COMPLETE'},
          {finished: true, runId: 'run-2', status: 'FAILED'},
        ])
      })

      it.each(['FAILED', 'ABORTED', 'EXPIRED'])('moves an item whose run ends %s to failed', async (status) => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        const tracker = scriptedTracker([
          {ref: 'line 1', runId: 'run-1', status},
          {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
        ])

        const summary = await triggerPayloads(target, store.source, {
          ...options,
          concurrency: concurrencyFor(tracker),
          state: store,
        })

        expect(summary).toMatchObject({failed: 1, succeeded: 1})
        expect(await bucket(store, 'failed.jsonl')).toBe('{"id":1}\n')
        expect(store.getState('line 1')?.error?.message).toContain(status)
      })

      it('leaves a paused run in progress', async () => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        const tracker = scriptedTracker([
          {ref: 'line 1', runId: 'run-1', status: 'PAUSED'},
          {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
        ])

        await triggerPayloads(target, store.source, {...options, concurrency: concurrencyFor(tracker), state: store})

        expect(store.counts()).toMatchObject({completed: 1, inProgress: 1})
        expect(store.getState('line 1')).toMatchObject({runStatus: 'PAUSED', status: 'in-progress'})
      })

      it('moves invalid items and rejected webhooks to failed straight away', async () => {
        const {options} = arrange([response(400, 'bad payload')])
        await writeFile(runOptions.inputPath, 'not json\n{"id":2}\n')
        const store = await createRun(runOptions)
        const tracker = scriptedTracker()

        await triggerPayloads(target, store.source, {...options, concurrency: concurrencyFor(tracker), state: store})

        expect(await bucket(store, 'failed.jsonl')).toBe('not json\n{"id":2}\n')
        expect(store.getState('line 2')?.error).toEqual({message: 'bad payload', status: 400})
        expect(tracker.track).not.toHaveBeenCalled()
      })

      it('records the correlation id before sending and the send time once accepted', async () => {
        const {options} = arrange([])
        const store = await createRun(runOptions)
        let recorded: undefined | {id: string; sentAt?: string; state?: string; stateId?: string}
        const fetchFn = vi.fn(async (_url: string, init: FetchInit) => {
          const id = (JSON.parse(init.body as string) as Record<string, string>)[CORRELATION_ID_FIELD]
          const state = store.getState('line 1')
          recorded ??= {id, sentAt: state?.sentAt, state: state?.status, stateId: state?.correlationId}
          return response(202)
        })

        await triggerPayloads(target, store.source, {
          ...options,
          fetch: fetchFn as unknown as typeof fetch,
          state: store,
        })

        expect(recorded?.state).toBe('in-progress')
        expect(recorded?.stateId).toBe(recorded?.id)
        expect(recorded?.sentAt).toBeUndefined()
        expect(store.getState('line 1')?.sentAt).toEqual(expect.any(String))
      })

      describe('resuming', () => {
        it('does not send completed items again and counts them in the totals', async () => {
          const {fetchMock, options} = arrange([])
          const first = await createRun(runOptions)
          const items = first.source.items()
          await items.next()
          await first.begin('line 1', 'id')
          await first.complete('line 1')

          const resumed = await findRun(runOptions)
          const summary = await triggerPayloads(target, resumed!.source, {...options, state: resumed})

          expect(fetchMock).toHaveBeenCalledTimes(1)
          expect(summary).toMatchObject({failed: 0, succeeded: 2})
          expect(resumed?.counts()).toMatchObject({completed: 1, inProgress: 1})
        })

        it('keeps tracking an in-progress run it already knows about without sending it again', async () => {
          const {fetchMock, options} = arrange([])
          const first = await interruptedRun(runOptions)
          await Promise.all(
            ['line 1', 'line 2'].map((ref) =>
              first.update(ref, {runId: `run-${ref}`, runStatus: 'RUNNING', sentAt: new Date().toISOString()}),
            ),
          )

          const resumed = await findRun(runOptions)
          const tracker = scriptedTracker([
            {ref: 'line 1', runId: 'run-line 1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-line 2', status: 'FAILED'},
          ])

          const summary = await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            state: resumed,
          })

          expect(fetchMock).not.toHaveBeenCalled()
          expect(tracker.track).toHaveBeenCalledWith(
            'id-line-1',
            'line 1',
            expect.objectContaining({runId: 'run-line 1'}),
          )
          expect(summary).toMatchObject({failed: 1, succeeded: 1})
          expect(resumed?.counts()).toEqual({completed: 1, failed: 1, inProgress: 0, pending: 0})
        })

        it('checks for the run of an item that may not have been sent and does not send it if one is found', async () => {
          const {fetchMock, options} = arrange([])
          await interruptedRun(runOptions)
          const resumed = await findRun(runOptions)
          const tracker = scriptedTracker(
            [
              {ref: 'line 1', runId: 'run-1', status: 'RUNNING'},
              {ref: 'line 2', runId: 'run-2', status: 'RUNNING'},
            ],
            [
              {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
              {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
            ],
          )

          await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            state: resumed,
          })

          expect(fetchMock).not.toHaveBeenCalled()
          expect(resumed?.counts()).toMatchObject({completed: 2, inProgress: 0})
        })

        it('sends an item again with the same correlation id when no run is found for it', async () => {
          const {fetchMock, options} = arrange([])
          await interruptedRun(runOptions)
          const resumed = await findRun(runOptions)
          const tracker = scriptedTracker(
            [{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}],
            [{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}],
            [{ref: 'line 2', runId: 'run-2', status: 'COMPLETE'}],
          )

          const summary = await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            state: resumed,
          })

          expect(fetchMock).toHaveBeenCalledTimes(1)
          const [, init] = fetchMock.mock.calls[0] as unknown as [string, FetchInit]
          expect(JSON.parse(init.body as string)).toEqual({[CORRELATION_ID_FIELD]: 'id-line-2', id: 2})
          expect(tracker.untrack).toHaveBeenCalledWith('id-line-2')
          expect(summary).toMatchObject({failed: 0, succeeded: 2})
          expect(resumed?.counts()).toMatchObject({completed: 2, inProgress: 0})
        })

        it('moves an item that cannot be sent again to failed without counting it twice', async () => {
          const {options} = arrange([response(400, 'rejected')])
          await interruptedRun(runOptions)
          const resumed = await findRun(runOptions)
          const tracker = scriptedTracker(
            [{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}],
            [{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}],
          )

          const summary = await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            state: resumed,
          })

          expect(summary).toMatchObject({failed: 1, succeeded: 1})
          expect(resumed?.getState('line 2')).toMatchObject({error: {status: 400}, status: 'failed'})
        })
      })

      it('reports every accepted payload through onSent', async () => {
        const {options} = arrange([response(202), response(400, 'bad')])
        const onSent = vi.fn()

        await triggerPayloads(target, twoPayloads(), {...options, onSent})

        expect(onSent.mock.calls).toEqual([['line 1']])
      })

      describe('output collection', () => {
        it('collects the output of runs that complete, before their items are moved to completed', async () => {
          const {options} = arrange([])
          const store = await createRun(runOptions)
          const tracker = scriptedTracker([
            {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-2', status: 'RUNNING'},
          ], [{ref: 'line 2', runId: 'run-2', status: 'COMPLETE'}])
          const statusWhenCollected: Array<string | undefined> = []
          const collect = vi.fn(async (runs: CompletedRun[]) => {
            for (const {ref} of runs) statusWhenCollected.push(store.getState(ref)?.status)
            return {collected: runs.length, missing: 0}
          })

          const summary = await triggerPayloads(target, store.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            outputs: collecting(collect),
            state: store,
          })

          expect(collectedBatches(collect, ({ref, runId}) => ({ref, runId}))).toEqual([
            [{ref: 'line 1', runId: 'run-1'}],
            [{ref: 'line 2', runId: 'run-2'}],
          ])
          expect(collect.mock.calls[0][0][0].correlationId).toBe(store.getState('line 1')?.correlationId)
          expect(statusWhenCollected).toEqual(['in-progress', 'in-progress'])
          expect(summary).toMatchObject({outputsCollected: 2, outputsMissing: 0})
          expect(store.counts()).toMatchObject({completed: 2})
        })

        it('does not collect from runs that did not complete', async () => {
          const {options} = arrange([])
          const store = await createRun(runOptions)
          const tracker = scriptedTracker([
            {ref: 'line 1', runId: 'run-1', status: 'FAILED'},
            {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
          ])
          const collect = vi.fn(async (runs: CompletedRun[]) => ({collected: runs.length, missing: 0}))

          await triggerPayloads(target, store.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            outputs: collecting(collect),
            state: store,
          })

          expect(collectedBatches(collect, ({ref}) => ref)).toEqual([['line 2']])
        })

        it('counts runs without output and reports a read error, and still completes the items', async () => {
          const {options} = arrange([])
          const store = await createRun(runOptions)
          const tracker = scriptedTracker([
            {ref: 'line 1', runId: 'run-1', status: 'COMPLETE'},
            {ref: 'line 2', runId: 'run-2', status: 'COMPLETE'},
          ])
          const onOutputError = vi.fn()

          const summary = await triggerPayloads(target, store.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            onOutputError,
            outputs: collecting(async () => ({collected: 0, error: 'boom', missing: 2})),
            state: store,
          })

          expect(onOutputError).toHaveBeenCalledWith('boom')
          expect(summary).toMatchObject({failed: 0, outputsCollected: 0, outputsMissing: 2})
          expect(store.counts()).toMatchObject({completed: 2, failed: 0})
        })

        it('collects nothing in a dry run', async () => {
          const {options} = arrange([])
          const first = await createRun(runOptions)
          await first.source.items().next()
          await first.begin('line 1', 'id-1')
          await first.update('line 1', {sentAt: new Date().toISOString()})
          const resumed = await findRun(runOptions, {readOnly: true})
          const tracker = scriptedTracker([{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}])
          const collect = vi.fn(async () => ({collected: 1, missing: 0}))

          await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            dryRun: true,
            outputs: collecting(collect),
            state: resumed,
          })

          expect(collect).not.toHaveBeenCalled()
        })
      })

      describe('dry run', () => {
        it('sends nothing, takes no hourly slot and reports each payload that would be sent', async () => {
          const {fetchMock, options, throttle} = arrange([])
          const onSent = vi.fn()
          const store = await createRun(runOptions, {readOnly: true})
          const tracker = scriptedTracker()

          const summary = await triggerPayloads(target, store.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            dryRun: true,
            onSent,
            state: store,
          })

          expect(fetchMock).not.toHaveBeenCalled()
          expect(throttle).not.toHaveBeenCalled()
          expect(tracker.track).not.toHaveBeenCalled()
          expect(onSent.mock.calls).toEqual([['line 1'], ['line 2']])
          expect(summary).toMatchObject({failed: 0, sent: 2, succeeded: 2})
        })

        it('reports invalid payloads as failures, as a real run does', async () => {
          const {fetchMock, options} = arrange([])
          const onFailure = vi.fn()
          const source = sourceOf([
            {payload: {}, ref: 'line 1'},
            {error: 'Invalid JSON', ref: 'line 2'},
          ])

          const summary = await triggerPayloads(target, source, {...options, dryRun: true, onFailure})

          expect(fetchMock).not.toHaveBeenCalled()
          expect(onFailure).toHaveBeenCalledWith({message: 'Invalid JSON', ref: 'line 2'})
          expect(summary).toMatchObject({failed: 1, succeeded: 1})
        })

        it('leaves nothing on disk changed, and does not send what a previous session sent or finished', async () => {
          const {fetchMock, options} = arrange([])
          const first = await createRun(runOptions)
          await first.source.items().next()
          await first.begin('line 1', 'id-1')
          await first.update('line 1', {sentAt: new Date().toISOString()})
          const manifest = await readFile(path.join(first.dir, 'manifest.json'), 'utf8')
          const resumed = await findRun(runOptions, {readOnly: true})
          const tracker = scriptedTracker([{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}])

          const summary = await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            dryRun: true,
            state: resumed,
          })

          expect(tracker.refresh).toHaveBeenCalled()
          expect(fetchMock).not.toHaveBeenCalled()
          expect(summary).toMatchObject({sent: 1})
          expect(resumed?.getState('line 1')).toMatchObject({runId: 'run-1', status: 'completed'})
          expect(await readFile(path.join(first.dir, 'manifest.json'), 'utf8')).toBe(manifest)
          expect(await bucket(first, 'completed.jsonl')).toBe('')
          expect(await bucket(first, 'in-progress.jsonl')).toBe('{"id":1}\n')
        })

        it('would send an unsent in-progress item again only when no run is found for it', async () => {
          const {fetchMock, options} = arrange([])
          const onSent = vi.fn()
          await interruptedRun(runOptions)
          const resumed = await findRun(runOptions, {readOnly: true})
          const tracker = scriptedTracker([{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}])

          await triggerPayloads(target, resumed!.source, {
            ...options,
            concurrency: concurrencyFor(tracker),
            dryRun: true,
            onSent,
            state: resumed,
          })

          expect(fetchMock).not.toHaveBeenCalled()
          expect(onSent.mock.calls).toEqual([['line 2']])
        })
      })
    })
  })
})
