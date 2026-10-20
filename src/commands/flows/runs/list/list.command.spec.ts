import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun, PageInfo} from '../../../../types/flows.js'

import {checkbox} from '../../../../lib/prompts.js'
import FlowsRunsList from './list.command.js'

vi.mock('../../../../lib/prompts.js', () => ({
  checkbox: vi.fn(),
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

function mockFlowRuns(runs: FlowRun[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentFlowRuns: {
            edges: runs.map((run) => ({node: run})),
            pageInfo: {
              endCursor: null,
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: null,
              ...pageInfo,
            },
          },
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

  function mockFlowScopedRuns(runs: FlowRun[]): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        json: async () => ({
          data: {
            node: {
              runs: {
                edges: runs.map((run) => ({node: run})),
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      })),
    )
  }

const sampleRun: FlowRun = {
  attributes: [{key: 'priority', value: 'high'}],
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'run-1',
  label: 'Launch campaign',
  status: 'COMPLETED',
  tags: ['campaign', 'q1'],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

function requestVariables(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  return (JSON.parse(init.body) as {variables: Record<string, unknown>}).variables
}

describe('flows runs list', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    // Render the table wide enough that cell values are not wrapped.
    vi.stubEnv('COLUMNS', '200')

    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => FlowsRunsList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsRunsList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists flow runs in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRuns([sampleRun])

    const {stdout} = await captureOutput(async () => FlowsRunsList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────┬────────────────────────┬────────────────┬──────────────────────────┬──────────────────────────┬────────────────────┐
        │  ID   │         Label          │     Status     │         Created          │         Updated          │        Tags        │
        ├───────┼────────────────────────┼────────────────┼──────────────────────────┼──────────────────────────┼────────────────────┤
        │ run-1 │ Launch campaign        │ COMPLETED      │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │ campaign, q1       │
        └───────┴────────────────────────┴────────────────┴──────────────────────────┴──────────────────────────┴────────────────────┘
      "
    `)
  })

  it('reports when there are no flow runs', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRuns([])

    const {stdout} = await captureOutput(async () => FlowsRunsList.run([]))
    expect(stdout).toEqual(`No flow runs found.\n`)
  })

  it('passes pagination flags to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRuns([sampleRun])

    await captureOutput(async () => FlowsRunsList.run(['--first', '5', '--after', 'cursor-1']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', first: 5, hubId: 'hub-123'})
  })

  it('returns the page as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRuns([sampleRun], {endCursor: 'cursor-2', hasNextPage: true})

    const {result} = await captureOutput<{pageInfo: PageInfo; runs: FlowRun[]}>(async () =>
      FlowsRunsList.run(['--json']),
    )

    expect(result?.runs).to.deep.equal([sampleRun])
    expect(result?.pageInfo.hasNextPage).to.equal(true)
    expect(result?.pageInfo.endCursor).to.equal('cursor-2')
  })

  describe('--status', () => {
    beforeEach(() => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
      mockFlowRuns([sampleRun])
    })

    afterEach(() => {
      vi.unstubAllEnvs()
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: undefined})
    })

    it('filters by a comma-separated list of statuses', async () => {
      await captureOutput(async () => FlowsRunsList.run(['--status', 'failed, ABORTED']))

      expect(requestVariables().filter).to.deep.equal({statuses: ['FAILED', 'ABORTED']})
      expect(checkbox).not.toHaveBeenCalled()
    })

    it('rejects unknown statuses', async () => {
      const {error} = await captureOutput(async () => FlowsRunsList.run(['--status', 'FAILED,NOPE']))

      expect(error?.message).to.contain('Invalid status "NOPE"')
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('sends no filter and does not prompt when not interactive', async () => {
      await captureOutput(async () => FlowsRunsList.run([]))

      expect(requestVariables().filter).to.equal(null)
      expect(checkbox).not.toHaveBeenCalled()
    })

    it('prompts for statuses in an interactive terminal', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      vi.mocked(checkbox).mockResolvedValueOnce(['RUNNING', 'PAUSED'] as never)

      await captureOutput(async () => FlowsRunsList.run([]))

      expect(checkbox).toHaveBeenCalledTimes(1)
      expect(requestVariables().filter).to.deep.equal({statuses: ['RUNNING', 'PAUSED']})
    })

    it('treats selecting nothing as no filter', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      vi.mocked(checkbox).mockResolvedValueOnce([] as never)

      await captureOutput(async () => FlowsRunsList.run([]))

      expect(requestVariables().filter).to.equal(null)
    })

    it('does not prompt when pagination flags are set', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})

      await captureOutput(async () => FlowsRunsList.run(['--first', '5', '--after', 'cursor-1']))

      expect(checkbox).not.toHaveBeenCalled()
      expect(requestVariables().filter).to.equal(null)
    })

    it('does not prompt under --json', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})

      await captureOutput(async () => FlowsRunsList.run(['--json']))

      expect(checkbox).not.toHaveBeenCalled()
    })
  })

  describe('--flow-id', () => {
    beforeEach(() => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    })

    afterEach(() => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: undefined})
    })

    it('lists the runs of the given flow using the flow query', async () => {
      mockFlowScopedRuns([sampleRun])

      const {result} = await captureOutput<{runs: FlowRun[]}>(async () =>
        FlowsRunsList.run(['--flow-id', 'flow-1', '--status', 'FAILED', '--json']),
      )

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
      expect(query).to.contain('... on ContentFlow')
      expect(variables).to.include({flowId: 'flow-1'})
      expect(variables.filter).to.deep.equal({statuses: ['FAILED']})
      expect(variables).not.toHaveProperty('hubId')
      expect(result?.runs).to.deep.equal([sampleRun])
    })

    it('uses the hub query when no flow id is given', async () => {
      mockFlowRuns([sampleRun])

      await captureOutput(async () => FlowsRunsList.run([]))

      expect(requestVariables()).to.include({hubId: 'hub-123'})
      expect(requestVariables()).not.toHaveProperty('flowId')
    })

    it('never prompts for a flow id', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      vi.mocked(checkbox).mockResolvedValueOnce([] as never)
      mockFlowRuns([sampleRun])

      await captureOutput(async () => FlowsRunsList.run([]))

      expect(requestVariables()).not.toHaveProperty('flowId')
    })

    it('errors when the flow does not exist', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({json: async () => ({data: {node: null}}), ok: true, status: 200, statusText: 'OK'})),
      )

      const {error} = await captureOutput(async () => FlowsRunsList.run(['--flow-id', 'missing']))

      expect(error?.message).to.contain('No flow found with id "missing"')
    })
  })
})
