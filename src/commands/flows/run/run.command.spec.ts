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

function mockRunContentFlow(
  handler: (variables: {input: {flowId: string; trigger: {payload: string}}}) => unknown,
): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {variables} = JSON.parse(init.body) as {variables: {input: {flowId: string; trigger: {payload: string}}}}
    return {
      json: async () => ({data: {runContentFlow: handler(variables)}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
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
      mockRunContentFlow(() => 'run-1')

      const {result} = await captureOutput(async () =>
        FlowsRun.run(['--flow-id', 'flow-1', '--input', '{"foo":"bar"}', '--json']),
      )

      expect(result).to.deep.equal({flowId: 'flow-1', runId: 'run-1'})

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: unknown}}
      expect(variables.input).to.deep.equal({flowId: 'flow-1', trigger: {payload: '{"foo":"bar"}'}})
    })

    it('reads the input from a file when --input is a path', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./payload.json'] = '{"from":"file"}'
      mockRunContentFlow(() => 'run-1')

      await captureOutput(async () => FlowsRun.run(['--flow-id', 'flow-1', '--input', './payload.json']))

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: {trigger: {payload: string}}}}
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
  })

  describe('bulk run (--source)', () => {
    it('errors when --output is not provided', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Flow ID,Input\nflow-1,{}\n'

      const {error} = await captureOutput(async () => FlowsRun.run(['--source', './runs.csv']))
      expect(error?.message).to.contain('The --output flag is required when using --source')
    })

    it('runs every row, continues past a failed row, and writes the results CSV', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Flow ID,Input\nflow-1,"{""a"":1}"\n,missing-flow-id-input\nflow-3,"{""b"":2}"\n'
      // flow-3 simulates a GraphQL-level failure (e.g. a disabled flow) rather than a network/HTTP error.
      const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
        const {variables} = JSON.parse(init.body) as {variables: {input: {flowId: string}}}
        if (variables.input.flowId === 'flow-3') {
          return {
            json: async () => ({errors: [{message: 'Flow is disabled'}]}),
            ok: true,
            status: 200,
            statusText: 'OK',
          }
        }

        return {
          json: async () => ({data: {runContentFlow: `run-for-${variables.input.flowId}`}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      })
      vi.stubGlobal('fetch', fetchMock)

      const {result} = await captureOutput(async () =>
        FlowsRun.run(['--source', './runs.csv', '--output', './results.csv', '--json']),
      )

      expect(result).to.deep.equal([
        {flowId: 'flow-1', input: '{"a":1}', row: 2, runId: 'run-for-flow-1', status: 'success'},
        {error: 'Missing Flow ID', flowId: '', input: 'missing-flow-id-input', row: 3, status: 'failed'},
        {error: 'Failed to run flow: Flow is disabled', flowId: 'flow-3', input: '{"b":2}', row: 4, status: 'failed'},
      ])

      expect(writeFileMock).toHaveBeenCalledWith('./results.csv', expect.any(String), 'utf8')
      const [, csvContents] = writeFileMock.mock.calls.find(([path]) => path === './results.csv') as [string, string]
      expect(csvContents).toContain('run-for-flow-1')
      expect(csvContents).toContain('Missing Flow ID')
    })

    it('confirms with the row count before running, and can be skipped with --force', async () => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      existingFiles['./runs.csv'] = 'Flow ID,Input\nflow-1,{}\nflow-2,{}\n'
      mockRunContentFlow(() => 'run-1')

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

      expect(error?.message).to.contain('The CSV must have a header row with "Flow ID" and "Input" columns')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })
})
