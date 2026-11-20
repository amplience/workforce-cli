import {captureOutput} from '@oclif/test'
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {describe, expect, it, vi} from 'vitest'

import FlowsTriggerWebhooks from './webhooks.command.js'
import {rawWebhook, runDirs, useRunFixture, WEBHOOK_URL} from './webhooks.command.test-utils.js'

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

const OUTPUT_NAME = 'Product description'

/** The hub's answers: the webhook, and for the events of each run a result event named OUTPUT_NAME. */
function mockHub(options: {failEvents?: boolean} = {}) {
  const eventRequests: Array<Record<string, unknown>> = []
  const fetchMock = vi.fn(async (url: string, init: {body: string}) => {
    if (url === WEBHOOK_URL) {
      return new Response('', {status: 202})
    }

    const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, string>}
    if (!query.includes('GetFlowRunEventsBatch')) {
      return {json: async () => ({data: {node: rawWebhook()}}), ok: true, status: 200, statusText: 'OK'}
    }

    eventRequests.push(variables)
    if (options.failEvents) {
      return {json: async () => ({errors: [{message: 'events unavailable'}]}), ok: true, status: 200, statusText: 'OK'}
    }

    const data = Object.fromEntries(
      Object.entries(variables)
        .filter(([key]) => key.startsWith('runId'))
        .map(([key, runId]) => [
          `run${key.slice('runId'.length)}`,
          {
            events: {
              edges: [
                {
                  node: {
                    __typename: 'ContentFlowRunActionResultEvent',
                    createdDate: '',
                    eventId: `event-${runId}`,
                    inMessages: JSON.stringify({in: {name: OUTPUT_NAME}}),
                    outMessages: JSON.stringify([
                      {data: {content: JSON.stringify({text: `for ${runId}`}), contentType: 'application/json'}, port: 'out'},
                    ]),
                    sequence: 10,
                  },
                },
              ],
            },
          },
        ]),
    )
    return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
  })
  vi.stubGlobal('fetch', fetchMock)
  return {eventRequests}
}

describe('flows trigger webhooks', () => {
  const f = useRunFixture()
  const {run} = f

  describe('output collection', () => {
    it('writes the output of each completed run, with its correlation id and source item, to the run directory', async () => {
      const {eventRequests} = mockHub()

      const {error, stdout} = await run('--collect-output', OUTPUT_NAME)

      const [runDir] = await runDirs(f.stateDir)
      const records = (await readFile(path.join(runDir, 'output.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>)
      const states = await Promise.all(
        ['line-1', 'line-2'].map(async (name) =>
          JSON.parse(await readFile(path.join(runDir, 'state', `${name}.json`), 'utf8')),
        ),
      )

      expect(error).toBeUndefined()
      expect(eventRequests.map((variables) => variables.last)).toEqual([5])
      expect(records).toEqual([
        {
          correlationId: states[0].correlationId,
          data: {text: 'for run-line 1'},
          name: OUTPUT_NAME,
          ref: 'line 1',
          runId: 'run-line 1',
        },
        {
          correlationId: states[1].correlationId,
          data: {text: 'for run-line 2'},
          name: OUTPUT_NAME,
          ref: 'line 2',
          runId: 'run-line 2',
        },
      ])
      expect(stdout).toContain('Outputs collected')
      expect(stdout).toContain(`Output: ${path.join(runDir, 'output.jsonl')}`)
      expect(JSON.parse(await readFile(path.join(runDir, 'manifest.json'), 'utf8')).history[0].settings).toMatchObject({
        collectOutput: {names: [OUTPUT_NAME]},
      })
    })

    it('writes collected output to the specified directory', async () => {
      mockHub()
      const outputDir = path.join(f.dir, 'custom', 'outputs')

      const {error, stdout} = await run('--collect-output', OUTPUT_NAME, '--collect-output-dir', outputDir)

      const [runDir] = await runDirs(f.stateDir)
      expect(error).toBeUndefined()
      expect(await readFile(path.join(outputDir, 'output.jsonl'), 'utf8')).toContain('"runId":"run-line 1"')
      await expect(readFile(path.join(runDir, 'output.jsonl'), 'utf8')).rejects.toThrow()
      expect(stdout).toContain(`Output: ${path.join(outputDir, 'output.jsonl')}`)
    })

    it('writes an output folder with a file per payload file for a folder input', async () => {
      mockHub()
      const payloads = path.join(f.dir, 'payloads')
      await mkdir(payloads)
      await writeFile(path.join(payloads, 'a.json'), '{"id":1}')
      await writeFile(path.join(payloads, 'b.json'), '{"id":2}')

      const {error, stdout} = await captureOutput(async () =>
        FlowsTriggerWebhooks.run([
          '--name',
          'orders',
          '--payloads',
          payloads,
          '--state-dir',
          f.stateDir,
          '--collect-output',
          OUTPUT_NAME,
        ]),
      )

      const [runDir] = await runDirs(f.stateDir)
      const outputDir = path.join(runDir, 'output')
      const states = await Promise.all(
        ['a.json', 'b.json'].map(async (name) =>
          JSON.parse(await readFile(path.join(runDir, 'state', name), 'utf8')),
        ),
      )

      expect(error).toBeUndefined()
      expect(await readdir(outputDir)).toEqual(['a.json', 'b.json'])
      expect(JSON.parse(await readFile(path.join(outputDir, 'a.json'), 'utf8'))).toEqual([
        {correlationId: states[0].correlationId, data: {text: 'for run-a.json'}, name: OUTPUT_NAME, ref: 'a.json', runId: 'run-a.json'},
      ])
      await expect(readFile(path.join(runDir, 'output.jsonl'), 'utf8')).rejects.toThrow()
      expect(stdout).toContain(`Output: ${outputDir}`)
    })

    it('no longer accepts an --output flag', async () => {
      mockHub()

      const {error} = await run('--collect-output', OUTPUT_NAME, '--output', 'json')

      expect(error?.message).toContain('Nonexistent flag: --output')
    })

    it('still completes every item when the output cannot be read', async () => {
      mockHub({failEvents: true})

      const {error, stdout} = await run('--collect-output', OUTPUT_NAME)

      const [runDir] = await runDirs(f.stateDir)
      expect(error).toBeUndefined()
      expect(JSON.parse(await readFile(path.join(runDir, 'manifest.json'), 'utf8')).status).toBe('complete')
      expect(stdout).toContain('Runs without output')
    })

    it('makes no extra requests and writes no output without --collect-output', async () => {
      const {eventRequests} = mockHub()

      const {stdout} = await run()

      const [runDir] = await runDirs(f.stateDir)
      expect(eventRequests).toEqual([])
      expect(stdout).not.toContain('Output')
      await expect(readFile(path.join(runDir, 'output.jsonl'), 'utf8')).rejects.toThrow()
    })

    it('collects nothing in a dry run, but says what it would collect', async () => {
      const {eventRequests} = mockHub()

      const {stderr, stdout} = await run('--collect-output', OUTPUT_NAME, '--dry-run')

      expect(eventRequests).toEqual([])
      expect(stdout).not.toContain('Output:')
      expect(stderr).toContain(`Would collect output named "${OUTPUT_NAME}"`)
    })
  })
})
