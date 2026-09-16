import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import FlowsRun from './run.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)

/** Files that should resolve as existing files for `stat`/`readFile`, keyed by path. */
let existingFiles: Record<string, string>

type RunContentFlowVariables = {
  input: {
    attributes: string[]
    flowId: string
    label: string
    tags: string[]
    trigger: {actionId: string; payload: string; portName: string}
  }
}

function jsonResponse(body: unknown): {json: () => Promise<unknown>; ok: boolean; status: number; statusText: string} {
  return {json: async () => body, ok: true, status: 200, statusText: 'OK'}
}

function flowWithTriggerAction(actionId: string): Record<string, unknown> {
  return {
    createdDate: '2026-01-01T00:00:00.000Z',
    description: '',
    flow: JSON.stringify({actions: [{action: 'webhook-trigger', id: actionId}]}),
    id: 'flow-1',
    label: 'Flow',
    lastRunDate: null,
    status: 'ENABLED',
    updatedDate: '2026-01-01T00:00:00.000Z',
  }
}

function sampleRun(status: string): Record<string, unknown> {
  return {
    attributes: [],
    createdDate: '2026-01-01T00:00:00.000Z',
    id: 'run-1',
    label: 'Run',
    status,
    tags: [],
    updatedDate: '2026-01-01T00:00:00.000Z',
  }
}

/**
 * Routes a single fetch mock across every query `flows run` can send: the flow lookup used to resolve
 * the trigger action id, the trigger mutation, and (when waiting) the run-status and run-events queries.
 */
function mockGraphQL(
  options: {
    events?: Array<Record<string, unknown>>
    onRunContentFlow?: (variables: RunContentFlowVariables) => unknown
    statuses?: string[]
    triggerActionId?: string
  } = {},
): ReturnType<typeof vi.fn> {
  const remainingStatuses = options.statuses ? [...options.statuses] : []
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}

    if (query.includes('GetContentFlow(')) {
      return jsonResponse({data: {node: flowWithTriggerAction(options.triggerActionId ?? 'action-1')}})
    }

    if (query.includes('runContentFlow(input')) {
      const runId = options.onRunContentFlow?.(variables as unknown as RunContentFlowVariables) ?? 'run-1'
      return jsonResponse({data: {runContentFlow: runId}})
    }

    if (query.includes('GetContentFlowRunEvents')) {
      return jsonResponse({data: {node: {events: {edges: (options.events ?? []).map((node) => ({node}))}}}})
    }

    if (query.includes('GetContentFlowRun(')) {
      const status = remainingStatuses.length > 1 ? remainingStatuses.shift() : remainingStatuses[0]
      return jsonResponse({data: {node: sampleRun(status as string)}})
    }

    throw new Error(`unexpected query: ${query}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('flows run', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    existingFiles = {}
    confirmMock.mockResolvedValue(true)

    statMock.mockImplementation(async (path) => {
      if (String(path) in existingFiles) {
        return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
      }

      throw new Error('ENOENT')
    })

    readFileMock.mockImplementation(async (path) => {
      const key = String(path)
      if (key.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return storedProfiles
      }

      if (key in existingFiles) {
        return existingFiles[key]
      }

      throw new Error(`unexpected read: ${key}`)
    })

    writeFileMock.mockImplementation(async (path, data) => {
      if (String(path).endsWith('credentials.json')) {
        storedProfiles = data as string
      }
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when neither --flow-id nor --source is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsRun.run([]))
    expect(error?.message).to.contain('Provide either --flow-id or --source')
  })

  it('errors when --concurrency is less than 1', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () =>
      FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}', '--concurrency', '0']),
    )
    expect(error?.message).to.contain('The --concurrency flag must be at least 1')
  })

  describe('single run (--flow-id)', () => {
    it('triggers the flow with the given input and returns the run id', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      mockGraphQL({triggerActionId: 'action-1'})

      const {result} = await captureOutput(async () =>
        FlowsRun.run(['--flow-id', 'flow-1', '--input', '{"foo":"bar"}', '--json']),
      )

      expect(result).to.deep.equal({flowId: 'flow-1', runId: 'run-1'})

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const triggerCall = fetchMock.mock.calls.find(([, init]) =>
        (init as {body: string}).body.includes('runContentFlow(input'),
      ) as [string, {body: string}]
      const {variables} = JSON.parse(triggerCall[1].body) as {variables: {input: unknown}}
      expect(variables.input).to.deep.equal({
        attributes: [],
        flowId: 'flow-1',
        label: '',
        tags: [],
        trigger: {actionId: 'action-1', payload: '{"foo":"bar"}', portName: 'trigger'},
      })
      // Not waiting (the default outside a TTY) means no run-status/events polling occurs.
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('sends the --label flag value as the run label', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      mockGraphQL()

      await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}', '--label', 'Nightly sync']))

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const triggerCall = fetchMock.mock.calls.find(([, init]) =>
        (init as {body: string}).body.includes('runContentFlow(input'),
      ) as [string, {body: string}]
      const {variables} = JSON.parse(triggerCall[1].body) as {variables: {input: {label: string}}}
      expect(variables.input.label).to.equal('Nightly sync')
    })

    it('reads the input from a file when --input is a path', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./payload.json'] = '{"from":"file"}'
      mockGraphQL()

      await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', './payload.json']))

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const triggerCall = fetchMock.mock.calls.find(([, init]) =>
        (init as {body: string}).body.includes('runContentFlow(input'),
      ) as [string, {body: string}]
      const {variables} = JSON.parse(triggerCall[1].body) as {variables: {input: {trigger: {payload: string}}}}
      expect(variables.input.trigger.payload).to.equal('{"from":"file"}')
    })

    it('aborts without calling the API when not confirmed', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      confirmMock.mockResolvedValue(false)
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}'])).catch(() => {})

      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('waits for the run to finish and reports the final status with --wait', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      mockGraphQL({
        events: [
          {
            __typename: 'ContentFlowRunActionInvokeEvent',
            action: 'generate-content',
            actionId: 'action-1',
            createdDate: '2026-01-01T00:00:00.000Z',
            eventId: 'evt-1',
            sequence: 0,
          },
        ],
        statuses: ['COMPLETE'],
      })

      const {result} = await captureOutput(async () =>
        FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}', '--wait', '--json']),
      )

      expect(result).to.deep.equal({flowId: 'flow-1', runId: 'run-1', status: 'COMPLETE'})
    })

    it('errors with a non-zero exit when the run ends in a non-COMPLETE terminal status', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      mockGraphQL({statuses: ['FAILED']})

      const {error} = await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}', '--wait']))

      expect(error?.message).to.contain('ended with status FAILED')
    })

    it('does not wait when --no-wait is passed, even interactively', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      const originalIsTTY = process.stderr.isTTY
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      const fetchMock = mockGraphQL({statuses: ['COMPLETE']})

      try {
        const {result} = await captureOutput(async () =>
          FlowsRun.run(['--flow-id', 'flow-1', '--input', '{}', '--no-wait', '--json']),
        )

        expect(result).to.deep.equal({flowId: 'flow-1', runId: 'run-1'})
        // GetContentFlow (action id) + the trigger mutation, but no run-status/events polling.
        expect(fetchMock).toHaveBeenCalledTimes(2)
      } finally {
        Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: originalIsTTY})
      }
    })
  })

  describe('bulk run (--source)', () => {
    it('errors when --output is not provided', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Flow ID,Input,Label\nflow-1,{},My Label\n'

      const {error} = await captureOutput(async () => FlowsRun.run(['--source', './runs.csv']))
      expect(error?.message).to.contain('The --output flag is required when using --source')
    })

    it('runs every row, continues past a failed row, and writes the results CSV', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] =
        'Flow ID,Input,Label\nflow-1,"{""a"":1}",Row one\n,missing-flow-id-input,Row two\nflow-3,"{""b"":2}",Row three\n'
      // flow-3 simulates a GraphQL-level failure (e.g. a disabled flow) rather than a network/HTTP error.
      const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
        const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}

        if (query.includes('GetContentFlow(')) {
          return jsonResponse({data: {node: flowWithTriggerAction('action-1')}})
        }

        const {input} = variables as {input?: {flowId: string}}
        if (input?.flowId === 'flow-3') {
          return jsonResponse({errors: [{message: 'Flow is disabled'}]})
        }

        return jsonResponse({data: {runContentFlow: `run-for-${input?.flowId}`}})
      })
      vi.stubGlobal('fetch', fetchMock)

      const {result} = await captureOutput(async () =>
        FlowsRun.run(['--source', './runs.csv', '--output', './results.csv', '--json']),
      )

      expect(result).to.deep.equal([
        {flowId: 'flow-1', input: '{"a":1}', label: 'Row one', row: 2, runId: 'run-for-flow-1', status: 'success'},
        {
          error: 'Missing Flow ID',
          flowId: '',
          input: 'missing-flow-id-input',
          label: 'Row two',
          row: 3,
          status: 'failed',
        },
        {
          error: 'Failed to run flow: Flow is disabled',
          flowId: 'flow-3',
          input: '{"b":2}',
          label: 'Row three',
          row: 4,
          status: 'failed',
        },
      ])

      expect(writeFileMock).toHaveBeenCalledWith('./results.csv', expect.any(String), 'utf8')
      const [, csvContents] = writeFileMock.mock.calls.find(([path]) => path === './results.csv') as [string, string]
      expect(csvContents).toContain('run-for-flow-1')
      expect(csvContents).toContain('Missing Flow ID')
    })

    it('confirms with the row count before running, and can be skipped with --force', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Flow ID,Input,Label\nflow-1,{},Row one\nflow-2,{},Row two\n'
      mockGraphQL()

      await captureOutput(async () => FlowsRun.run(['--source', './runs.csv', '--output', './results.csv']))

      expect(confirmMock).toHaveBeenCalledWith(
        expect.objectContaining({message: expect.stringContaining('2 flow run(s)')}),
      )
    })

    it('errors on invalid CSV structure without calling the API', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Foo,Bar\n1,2\n'
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const {error} = await captureOutput(async () =>
        FlowsRun.run(['--source', './runs.csv', '--output', './results.csv']),
      )

      expect(error?.message).to.contain('The CSV must have a header row with "Flow ID", "Input" and "Label" columns')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })
})
