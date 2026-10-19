import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {describe, expect, it, vi} from 'vitest'

import {mockFetch, rawWebhook, useRunFixture} from './webhooks.command.test-utils.js'

vi.mock('../../../../lib/prompts.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../lib/prompts.js')>()
  return {...actual, confirm: vi.fn(async () => true)}
})

// Every webhook the hub accepts is treated as starting a run that has completed by the next poll.
vi.mock('./webhooks.tracker.service.js', () => ({
  createHubRunTracker() {
    const waiting = new Map<string, string>()
    return {
      activeCount: () => waiting.size,
      expireStale: () => [],
      async refresh() {
        const updates = [...waiting.values()].map((ref) => ({ref, runId: `run-${ref}`, status: 'COMPLETE'}))
        waiting.clear()
        return updates
      },
      track(correlationId: string, ref: string) {
        waiting.set(correlationId, ref)
      },
      untrack: (correlationId: string) => waiting.delete(correlationId),
    }
  },
}))

vi.mock('../../../../lib/credentials.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../lib/credentials.js')>()
  return {
    ...actual,
    getDefaultProfile: vi.fn(async () => 'dev'),
    getProfile: vi.fn(async () => ({
      hubId: 'hub-1',
      token: 'token',
      webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}},
    })),
  }
})

describe('flows trigger webhooks', () => {
  const f = useRunFixture()
  const {run} = f

  describe('log file', () => {
    it('records the checks, each payload, and the status and response of each failure, but never the payloads', async () => {
      mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 2 ? 400 : 202))
      const logFile = path.join(f.dir, 'logs', 'trigger.log')
      // Wide enough that the path is not wrapped across table lines.
      vi.stubEnv('COLUMNS', '300')

      const {stdout} = await run('--log-file', logFile)

      const lines = (await readFile(logFile, 'utf8')).trim().split('\n')
      expect(lines[0]).toMatch(/^# \S+ — trigger 2 payload\(s\) to webhook "orders" from /)
      expect(lines.slice(1).map((line) => line.replace(/^\S+ /, ''))).toEqual([
        '[INFO]  Webhook "orders" (webhook-1) exists on this hub and has a URL',
        '[INFO]  Signing: not required',
        '[INFO]  Found 2 payload(s)',
        '[INFO]  manifest.json was updated (session 1 started)',
        '[INFO]  State file state/line-1.json was updated (status changed from pending to in-progress)',
        '[INFO]  Payload line 1 was moved (from pending to in-progress)',
        '[INFO]  State file state/line-1.json was updated (webhook sent)',
        '[INFO]  Triggered line 1',
        '[INFO]  State file state/line-2.json was updated (status changed from pending to in-progress)',
        '[INFO]  Payload line 2 was moved (from pending to in-progress)',
        '[INFO]  State file state/line-2.json was updated (status changed from in-progress to failed)',
        '[INFO]  Payload line 2 was moved (from in-progress to failed)',
        '[ERROR] ✗ line 2: HTTP 400: rejected',
        '[INFO]  Matched line 1 to run run-line 1',
        '[INFO]  State file state/line-1.json was updated (run run-line 1 is COMPLETE, status changed from in-progress to completed)',
        '[INFO]  Payload line 1 was moved (from in-progress to completed)',
        '[INFO]  manifest.json was updated (session 1 finished, run complete)',
        '[INFO]  Triggered 1, completed 1, failed 1, still running 0',
        expect.stringMatching(/^\[INFO\] {2}Retried 0, rate limited \(429\) 0, paused 0s, elapsed \d+s$/),
      ])
      expect(stdout).toContain(`│ Log file      │ ${logFile}`)
    })

    it('does not print a line for each matched run when not on a terminal', async () => {
      mockFetch(rawWebhook(), () => 202)

      const {stderr} = await run()

      expect(stderr).not.toContain('matched')
      expect(stderr).not.toContain('Waiting for')
    })

    it('does not mention a log when no log f.file is given', async () => {
      mockFetch(rawWebhook(), () => 202)

      const {stdout} = await run()

      expect(stdout).not.toContain('Log:')
    })
  })
})
