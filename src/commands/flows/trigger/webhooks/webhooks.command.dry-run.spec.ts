import {readdir, readFile, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../../lib/prompts.js'
import {mockFetch, rawWebhook, runDirs, useRunFixture, withTty} from './webhooks.command.test-utils.js'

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

  describe('dry run', () => {
    const hmac = {
      __typename: 'WebhookListenerSecurityHMAC',
      algorithm: 'SHA256',
      digestPrefix: null,
      encoding: 'BASE64',
      header: 'x-sig',
    }

    it('sends nothing and writes no state, but reports what would be sent', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)

      const {error, stdout} = await run('--dry-run')

      expect(error).toBeUndefined()
      expect(bodies).toEqual([])
      await expect(readdir(f.stateDir)).rejects.toThrow()
      expect(stdout).toContain('This run (dry run)')
      expect(stdout).toMatch(/Would trigger\s+│ 2\s/)
      expect(stdout).not.toContain('State:')
    })

    it('logs the same checks, items and file changes as a real run, marked [dry-run]', async () => {
      mockFetch(rawWebhook(), () => 202)
      const logFile = path.join(f.dir, 'dry.log')

      await run('--dry-run', '--log-file', logFile)

      const lines = (await readFile(logFile, 'utf8')).trim().split('\n')
      expect(lines[0]).toMatch(/^# \S+ — \[dry-run\] trigger 2 payload\(s\)/)
      expect(lines.slice(1).map((line) => line.replace(/^\S+ /, ''))).toEqual([
        '[INFO]  [dry-run] Webhook "orders" (webhook-1) exists on this hub and has a URL',
        '[INFO]  [dry-run] Signing: not required',
        '[INFO]  [dry-run] Found 2 payload(s)',
        '[INFO]  [dry-run] manifest.json would be updated (session 1 started)',
        '[INFO]  [dry-run] State file state/line-1.json would be updated (status changed from pending to in-progress)',
        '[INFO]  [dry-run] Payload line 1 would be moved (from pending to in-progress)',
        '[INFO]  [dry-run] State file state/line-1.json would be updated (webhook sent)',
        '[INFO]  [dry-run] Would trigger line 1',
        '[INFO]  [dry-run] State file state/line-2.json would be updated (status changed from pending to in-progress)',
        '[INFO]  [dry-run] Payload line 2 would be moved (from pending to in-progress)',
        '[INFO]  [dry-run] State file state/line-2.json would be updated (webhook sent)',
        '[INFO]  [dry-run] Would trigger line 2',
        '[INFO]  [dry-run] manifest.json would be updated (session 1 finished, run incomplete)',
        '[INFO]  [dry-run] Would trigger 2, failed 0',
      ])
    })

    it('reports invalid payloads, and exits with an error as a real run does', async () => {
      await writeFile(f.file, '{"id":1}\nnot json\n')
      const bodies = mockFetch(rawWebhook(), () => 202)
      const logFile = path.join(f.dir, 'dry.log')

      const {error, stdout} = await run('--dry-run', '--log-file', logFile)

      expect(bodies).toEqual([])
      expect(stdout).toMatch(/Would trigger\s+│ 1\s/)
      expect(stdout).toMatch(/Failed\s+│ 1\s/)
      expect(await readFile(logFile, 'utf8')).toContain('[ERROR] [dry-run] ✗ line 2:')
      expect(error?.message).toBe('1 of 2 payloads failed')
    })

    it('fails the checks in the same way as a real run when the signing secret is missing', async () => {
      const bodies = mockFetch(rawWebhook({security: hmac}), () => 202)

      const {error} = await run('--dry-run')

      expect(bodies).toEqual([])
      expect(error?.message).toContain('requires a signing secret')
    })

    it('fails the checks in the same way as a real run when the webhook is not on the hub', async () => {
      mockFetch(rawWebhook({cmsHub: {id: 'other-hub'}}), () => 202)

      const {error} = await run('--dry-run')

      expect(error?.message).toContain('does not belong to the hub')
    })

    it('resumes a previous run without changing it, and only reports the items left', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      bodies.length = 0
      await writeFile(f.file, '{"id":1}\n{"id":2}\n{"id":3}\n')
      const [runDir] = await runDirs(f.stateDir)
      const before = await readFile(path.join(runDir, 'manifest.json'), 'utf8')

      const {stdout} = await run('--dry-run')

      expect(bodies).toEqual([])
      expect(stdout).toMatch(/Would trigger\s+│ 1\s/)
      expect(stdout).toMatch(/Completed\s+│ 2\s/)
      expect(await readFile(path.join(runDir, 'manifest.json'), 'utf8')).toBe(before)
    })

    it('asks whether to continue exactly as a real run does, and previews starting again when the answer is no', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      bodies.length = 0
      vi.mocked(confirm).mockClear()
      vi.mocked(confirm).mockResolvedValueOnce(false)
      let output = ''

      await withTty(true, async () => {
        output = (await run('--dry-run')).stdout
      })

      expect(confirm).toHaveBeenCalledOnce()
      expect(bodies).toEqual([])
      expect(output).toMatch(/Would trigger\s+│ 2\s/)
      expect((await runDirs(f.stateDir)).filter((name) => name.includes('.archived-'))).toHaveLength(0)
    })

    it('does not ask, and previews starting again, when --restart is given', async () => {
      mockFetch(rawWebhook(), () => 202)
      await run()
      vi.mocked(confirm).mockClear()

      const {stdout} = await run('--dry-run', '--restart')

      expect(confirm).not.toHaveBeenCalled()
      expect(stdout).toMatch(/Would trigger\s+│ 2\s/)
      expect((await runDirs(f.stateDir)).filter((name) => name.includes('.archived-'))).toHaveLength(0)
    })
  })
})
