import {captureOutput} from '@oclif/test'
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../../lib/prompts.js'
import FlowsTriggerWebhooks from './webhooks.command.js'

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

const WEBHOOK_URL = 'https://hooks.example.com/webhook-1'

function rawWebhook(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    cmsHub: {id: 'hub-1'},
    createdDate: '2024-01-01T00:00:00Z',
    id: 'webhook-1',
    label: 'Orders',
    organization: {id: 'org-1'},
    schema: '{}',
    security: {__typename: 'WebhookListenerSecurityNone'},
    updatedDate: '2024-01-02T00:00:00Z',
    url: WEBHOOK_URL,
    ...overrides,
  }
}

function mockFetch(node: null | Record<string, unknown>, webhookStatus: (body: string) => number) {
  const webhookBodies: string[] = []
  const fetchMock = vi.fn(async (url: string, init: {body: string}) => {
    if (url === WEBHOOK_URL) {
      webhookBodies.push(init.body)
      const status = webhookStatus(init.body)
      return new Response(status === 202 ? '' : 'rejected', {status})
    }

    return {json: async () => ({data: {node}}), ok: true, status: 200, statusText: 'OK'}
  })
  vi.stubGlobal('fetch', fetchMock)
  return webhookBodies
}

async function runDirs(stateDir: string): Promise<string[]> {
  const parent = path.join(stateDir, 'trigger', 'dev')
  return (await readdir(parent)).map((name) => path.join(parent, name))
}

async function withTty(isTTY: boolean, action: () => Promise<void>): Promise<void> {
  const original = process.stderr.isTTY
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: isTTY})
  try {
    await action()
  } finally {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: original})
  }
}

describe('flows trigger webhooks', () => {
  let dir: string
  let file: string
  let stateDir: string
  let pollSpy: ReturnType<typeof vi.spyOn>

  const run = (...extra: string[]) =>
    captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file, '--state-dir', stateDir, ...extra]),
    )

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'trigger-webhooks-'))
    file = path.join(dir, 'data.jsonl')
    stateDir = path.join(dir, 'state')
    await writeFile(file, '{"id":1}\n{"id":2}\n')
    // Skips the wait between polls for runs to finish.
    const realSetTimeout = globalThis.setTimeout
    pollSpy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation(((handler: () => void, ms?: number) =>
        realSetTimeout(handler, ms === 5000 ? 0 : ms)) as unknown as typeof setTimeout)
  })

  afterEach(async () => {
    pollSpy.mockRestore()
    vi.unstubAllGlobals()
    await rm(dir, {force: true, recursive: true})
  })

  it('sends every record and prints a summary', async () => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error, stdout} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]),
    )

    expect(error).toBeUndefined()
    expect(bodies.map((body) => JSON.parse(body).id)).toEqual([1, 2])
    expect(stdout).toContain('Triggered')
    expect(stdout).toContain('Completed')
    expect(stdout).toContain('Failed')
  })

  it('exits with an error after the summary when any payload fails', async () => {
    mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 2 ? 400 : 202))

    const {error, stdout} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]),
    )

    expect(stdout).toContain('This run')
    expect(error?.message).toBe('1 of 2 payloads failed')
  })

  it('sends nothing when the webhook is not on the profile hub', async () => {
    const bodies = mockFetch(rawWebhook({cmsHub: {id: 'other-hub'}}), () => 202)

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('does not belong to the hub')
    expect(bodies).toEqual([])
  })

  it('sends nothing when an HMAC webhook has no saved secret', async () => {
    const bodies = mockFetch(
      rawWebhook({
        security: {
          __typename: 'WebhookListenerSecurityHMAC',
          algorithm: 'SHA256',
          digestPrefix: null,
          encoding: 'BASE64',
          header: 'x-sig',
        },
      }),
      () => 202,
    )

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('requires a signing secret')
    expect(bodies).toEqual([])
  })

  it('errors for an unknown saved webhook', async () => {
    mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'nope', '--payloads', file]))

    expect(error?.message).toContain('No saved webhook "nope"')
  })

  it.each(['--max-concurrency', '--match-timeout'])('rejects a %s below 1', async (flag) => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file, flag, '0']),
    )

    expect(error?.message).toContain(flag)
    expect(bodies).toEqual([])
  })

  it('accepts a concurrency limit above the number of payloads', async () => {
    const bodies = mockFetch(rawWebhook(), () => 202)

    const {error} = await captureOutput(async () =>
      FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file, '--max-concurrency', '5']),
    )

    expect(error).toBeUndefined()
    expect(bodies).toHaveLength(2)
  })

  it('errors when the input has no payloads', async () => {
    mockFetch(rawWebhook(), () => 202)
    await writeFile(file, '\n')

    const {error} = await captureOutput(async () => FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', file]))

    expect(error?.message).toContain('No payloads found')
  })

  describe('run state', () => {
    it('records the outcome of each payload in the state directory without copying them', async () => {
      mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 2 ? 400 : 202))

      const {stdout} = await run()

      const [runDir] = await runDirs(stateDir)
      expect(await readFile(path.join(runDir, 'completed.jsonl'), 'utf8')).toBe('{"id":1}\n')
      expect(await readFile(path.join(runDir, 'failed.jsonl'), 'utf8')).toBe('{"id":2}\n')
      expect(await readFile(path.join(runDir, 'in-progress.jsonl'), 'utf8')).toBe('')
      expect(await readFile(file, 'utf8')).toBe('{"id":1}\n{"id":2}\n')
      expect(stdout).toContain(`State: ${runDir}`)
    })

    it('keeps state in folders when the payloads are a folder of json files', async () => {
      const folder = path.join(dir, 'folder')
      await mkdir(folder)
      await writeFile(path.join(folder, 'a.json'), '{"id":"a"}')
      await writeFile(path.join(folder, 'b.json'), '{"id":"b"}')
      mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 'b' ? 400 : 202))

      await captureOutput(async () =>
        FlowsTriggerWebhooks.run(['--name', 'orders', '--payloads', folder, '--state-dir', stateDir]),
      )

      const [runDir] = await runDirs(stateDir)
      expect(await readdir(path.join(runDir, 'completed'))).toEqual(['a.json'])
      expect(await readdir(path.join(runDir, 'failed'))).toEqual(['b.json'])
      expect(await readdir(path.join(runDir, 'in-progress'))).toEqual([])
      expect(await readdir(folder)).toEqual(['a.json', 'b.json'])
    })

    it('resumes without prompting when there is no terminal, and never sends completed items again', async () => {
      const bodies = mockFetch(rawWebhook(), (body) => (JSON.parse(body).id === 2 ? 400 : 202))
      await run()
      expect(bodies.map((body) => JSON.parse(body).id)).toEqual([1, 2])

      bodies.length = 0
      const {error} = await run()

      expect(bodies).toEqual([])
      expect(error?.message).toBe('1 of 2 payloads failed')
      expect(confirm).not.toHaveBeenCalled()
    })

    it('sends only the items that are left when a run is resumed', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      const [runDir] = await runDirs(stateDir)
      // Simulate an interruption after the first item.
      await rm(path.join(runDir, 'state', 'line-2.json'))

      bodies.length = 0
      const {error} = await run()

      expect(error).toBeUndefined()
      expect(bodies.map((body) => JSON.parse(body).id)).toEqual([2])
    })

    it('records the run in manifest.json, counting each session that had work to do', async () => {
      mockFetch(rawWebhook(), () => 202)
      await run()
      const [runDir] = await runDirs(stateDir)
      const manifestPath = path.join(runDir, 'manifest.json')

      const first = JSON.parse(await readFile(manifestPath, 'utf8'))
      expect(first).toMatchObject({
        inputPath: file,
        kind: 'jsonl',
        profile: 'dev',
        sessions: 1,
        status: 'complete',
        total: 2,
        webhook: {id: 'webhook-1', name: 'orders'},
      })
      expect(first.history).toHaveLength(1)
      expect(first.history[0]).toMatchObject({
        settings: {matchTimeoutMinutes: 10, maxConcurrency: 10},
        triggered: {completed: 2, failed: 0, inProgress: 0, sent: 2},
      })

      await run()

      const second = JSON.parse(await readFile(manifestPath, 'utf8'))
      expect(second.sessions).toBe(1)
      expect(second.history).toHaveLength(1)
    })

    it('reports what this command did separately from what earlier commands did', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      const first = await run()
      expect(first.stdout).toContain('This run')
      expect(first.stdout).not.toContain('Earlier runs')
      expect(first.stdout).not.toContain('Session')

      const [runDir] = await runDirs(stateDir)
      // Simulate an interruption after the first item.
      await rm(path.join(runDir, 'state', 'line-2.json'))
      bodies.length = 0

      const second = await run()

      expect(bodies.map((body) => JSON.parse(body).id)).toEqual([2])
      expect(second.stdout).toContain('Session')
      expect(second.stdout).toContain('Earlier runs')
      const [thisRun, earlier] = second.stdout.split('Earlier runs')
      expect(thisRun).toMatch(/Triggered\s+│ 1\s/)
      expect(thisRun).toMatch(/Completed\s+│ 1\s/)
      expect(earlier).toMatch(/Completed\s+│ 1\s/)
    })

    it('asks whether to continue when there is a terminal, and resumes if the answer is yes', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      bodies.length = 0
      vi.mocked(confirm).mockClear()

      await withTty(true, async () => {
        await run()
      })

      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          default: true,
          message: expect.stringContaining('2 completed, 0 failed, 0 in progress, 0 not sent'),
        }),
      )
      expect(bodies).toEqual([])
    })

    it('starts again and archives the previous run when the answer is no', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      bodies.length = 0
      vi.mocked(confirm).mockResolvedValueOnce(false)

      await withTty(true, async () => {
        await run()
      })

      expect(bodies.map((body) => JSON.parse(body).id)).toEqual([1, 2])
      expect((await runDirs(stateDir)).filter((name) => name.includes('.archived-'))).toHaveLength(1)
    })

    it('starts again without asking when --restart is given', async () => {
      const bodies = mockFetch(rawWebhook(), () => 202)
      await run()
      bodies.length = 0
      vi.mocked(confirm).mockClear()

      await withTty(true, async () => {
        await run('--restart')
      })

      expect(confirm).not.toHaveBeenCalled()
      expect(bodies.map((body) => JSON.parse(body).id)).toEqual([1, 2])
      expect((await runDirs(stateDir)).filter((name) => name.includes('.archived-'))).toHaveLength(1)
    })
  })
})
