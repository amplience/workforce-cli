import {describe, expect, it, vi} from 'vitest'

import {createRateLimiter, describeRateLimitWait} from './rate-limiter.js'

describe('rate-limiter', () => {
  describe('describeRateLimitWait', () => {
    it('describes a 429 retry wait with the attempt number', () => {
      const message = describeRateLimitWait({attempt: 1, maxRetries: 3, waitMs: 2000})

      expect(message(2)).toBe('Rate limited by the API — retrying in 2s (attempt 2/3)...')
    })
  })

  describe('createRateLimiter', () => {
    it('does not delay while under the limit', async () => {
      const sleep = vi.fn(async () => {})
      const onWait = vi.fn()
      const limiter = createRateLimiter({maxRequests: 3, now: () => 0, sleep, windowMs: 1000})

      await limiter.throttle(onWait)
      await limiter.throttle(onWait)
      await limiter.throttle(onWait)

      expect(sleep).not.toHaveBeenCalled()
      expect(onWait).not.toHaveBeenCalled()
    })

    it('waits for the window to free up before exceeding the limit', async () => {
      // Requests are instant, so time only advances when the limiter sleeps.
      let clock = 0
      const sleep = vi.fn(async (ms: number) => {
        clock += ms
      })
      const onWait = vi.fn()
      const limiter = createRateLimiter({maxRequests: 2, now: () => clock, sleep, windowMs: 1000})

      await limiter.throttle(onWait) // [0]
      await limiter.throttle(onWait) // [0, 0]
      await limiter.throttle(onWait) // limit hit -> wait out the full window

      expect(sleep).toHaveBeenCalledTimes(1)
      expect(sleep).toHaveBeenCalledWith(1000)
      expect(onWait).toHaveBeenCalledTimes(1)
      expect(onWait).toHaveBeenCalledWith(1000)
    })

    it('allows burstRequests through before pacing kicks in, then converges to the steady rate', async () => {
      // Requests are instant, so time only advances when the limiter sleeps.
      let clock = 0
      const sleep = vi.fn(async (ms: number) => {
        clock += ms
      })
      const waits: number[] = []
      const onWait = (waitMs: number): void => {
        waits.push(waitMs)
      }

      const limiter = createRateLimiter({burstRequests: 2, maxRequests: 4, now: () => clock, sleep, windowMs: 1000})

      for (let i = 0; i < 6; i++) {
        // eslint-disable-next-line no-await-in-loop
        await limiter.throttle(onWait)
      }

      // First two requests burst through; pacing then spreads the rest, quickly
      // converging to windowMs / maxRequests (250ms) instead of stalling for
      // the full window (1000ms) once the burst is used up.
      expect(waits).toEqual([500, 500, 250, 250])
    })

    it('serializes concurrent callers instead of racing on the same stale state', async () => {
      // Requests are instant, so time only advances when the limiter sleeps.
      let clock = 0
      const sleep = vi.fn(async (ms: number) => {
        clock += ms
      })
      const waits: number[] = []
      const order: number[] = []
      const limiter = createRateLimiter({burstRequests: 2, maxRequests: 4, now: () => clock, sleep, windowMs: 1000})

      // Fire all six concurrently, rather than awaiting each in turn.
      await Promise.all(
        [0, 1, 2, 3, 4, 5].map(async (i) => {
          await limiter.throttle((waitMs) => waits.push(waitMs))
          order.push(i)
        }),
      )

      // Concurrent callers still queue up in arrival order and converge on the
      // same pacing as sequential calls, instead of all reading the same stale
      // state and colliding on the same wait.
      expect(order).toEqual([0, 1, 2, 3, 4, 5])
      expect(waits).toEqual([500, 500, 250, 250])
    })

    it('backs off exponentially after a 429 until the retry budget is spent', async () => {
      const delays: number[] = []
      const sleep = vi.fn(async (ms: number) => {
        delays.push(ms)
      })
      const onWait = vi.fn()
      const limiter = createRateLimiter({baseBackoffMs: 100, maxRequests: 60, maxRetries: 3, sleep, windowMs: 60_000})

      expect(await limiter.handleRateLimited(0, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(1, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(2, onWait)).toBe(true)
      expect(await limiter.handleRateLimited(3, onWait)).toBe(false)

      expect(delays).toEqual([100, 200, 400])
      expect(onWait.mock.calls).toEqual([[100], [200], [400]])
    })

    it('caps the 429 backoff at one window', async () => {
      const sleep = vi.fn(async () => {})
      const limiter = createRateLimiter({baseBackoffMs: 1000, maxRequests: 60, maxRetries: 10, sleep, windowMs: 3000})

      await limiter.handleRateLimited(5) // 1000 * 2 ** 5 = 32000, capped to 3000

      expect(sleep).toHaveBeenCalledWith(3000)
    })
  })
})
