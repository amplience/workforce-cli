import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun} from '../../../../types/flows.js'

import {checkbox} from '../../../../lib/prompts.js'
import FlowsRunsExport from './export.command.js'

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

/** Mock fetch to return the given pages of runs in order. */
function mockRunPages(pages: FlowRun[][]): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn()
  for (const [index, runs] of pages.entries()) {
    const isLast = index === pages.length - 1
    fetchMock.mockResolvedValueOnce({
      json: async () => ({
        data: {
          node: {
            contentFlowRuns: {
              edges: runs.map((node) => ({node})),
              pageInfo: {
                endCursor: `cursor-${index}`,
                hasNextPage: !isLast,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function flowRun(id: string): FlowRun {
  return {
    attributes: [{key: 'priority', value: 'high'}],
    createdDate: '2026-01-01T00:00:00.000Z',
    id,
    label: id,
    status: 'COMPLETED',
    tags: ['campaign'],
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

function requestFilters(fetchMock: ReturnType<typeof vi.fn>): unknown[] {
  return fetchMock.mock.calls.map((call) => (JSON.parse(call[1].body) as {variables: {filter: unknown}}).variables.filter)
}

describe('flows runs export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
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
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => FlowsRunsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports runs as NDJSON by default, one per line', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = flowRun('first')
    const second = flowRun('second')
    mockRunPages([[first, second]])

    const {stdout} = await captureOutput(async () => FlowsRunsExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect(JSON.parse(lines[0])).to.deep.equal(first)
    expect(JSON.parse(lines[1])).to.deep.equal(second)
  })

  it('exports a JSON array when --output json is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = flowRun('first')
    mockRunPages([[first]])

    const {stdout} = await captureOutput(async () => FlowsRunsExport.run(['--output', 'json']))

    expect(JSON.parse(stdout)).to.deep.equal([first])
  })

  it('fetches every page of runs', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockRunPages([[flowRun('a')], [flowRun('b')], [flowRun('c')]])

    const {result} = await captureOutput<FlowRun[]>(async () => FlowsRunsExport.run(['--json']))

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result?.map((r) => r.id)).to.deep.equal(['a', 'b', 'c'])
  })

  describe('--status', () => {
    beforeEach(() => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    })

    afterEach(() => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: undefined})
    })

    it('applies the status filter to every page', async () => {
      const fetchMock = mockRunPages([[flowRun('a')], [flowRun('b')]])

      await captureOutput(async () => FlowsRunsExport.run(['--status', 'FAILED,EXPIRED']))

      const filter = {statuses: ['FAILED', 'EXPIRED']}
      expect(requestFilters(fetchMock)).to.deep.equal([filter, filter])
      expect(checkbox).not.toHaveBeenCalled()
    })

    it('rejects unknown statuses', async () => {
      const fetchMock = mockRunPages([[]])

      const {error} = await captureOutput(async () => FlowsRunsExport.run(['--status', 'DONE']))

      expect(error?.message).to.contain('Invalid status "DONE"')
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('sends no filter and does not prompt when not interactive', async () => {
      const fetchMock = mockRunPages([[flowRun('a')]])

      await captureOutput(async () => FlowsRunsExport.run([]))

      expect(requestFilters(fetchMock)).to.deep.equal([null])
      expect(checkbox).not.toHaveBeenCalled()
    })

    it('prompts for statuses in an interactive terminal', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      vi.mocked(checkbox).mockResolvedValueOnce(['QUEUED'] as never)
      const fetchMock = mockRunPages([[flowRun('a')]])

      await captureOutput(async () => FlowsRunsExport.run([]))

      expect(checkbox).toHaveBeenCalledTimes(1)
      expect(requestFilters(fetchMock)).to.deep.equal([{statuses: ['QUEUED']}])
    })

    it('does not prompt under --json', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      mockRunPages([[flowRun('a')]])

      await captureOutput(async () => FlowsRunsExport.run(['--json']))

      expect(checkbox).not.toHaveBeenCalled()
    })
  })

  describe('--flow-id', () => {
    beforeEach(() => {
      storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    })

    it('exports the runs of the given flow using the flow query', async () => {
      const fetchMock = vi.fn(async () => ({
        json: async () => ({
          data: {
            node: {
              runs: {
                edges: [{node: flowRun('a')}],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }))
      vi.stubGlobal('fetch', fetchMock)

      const {result} = await captureOutput<FlowRun[]>(async () =>
        FlowsRunsExport.run(['--flow-id', 'flow-1', '--status', 'FAILED', '--json']),
      )

      const [, init] = fetchMock.mock.calls[0] as unknown as [string, {body: string}]
      const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}
      expect(query).to.contain('... on ContentFlow')
      expect(variables).to.include({flowId: 'flow-1'})
      expect(variables.filter).to.deep.equal({statuses: ['FAILED']})
      expect(result?.map((r) => r.id)).to.deep.equal(['a'])
    })

    it('errors when the flow does not exist', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({json: async () => ({data: {node: null}}), ok: true, status: 200, statusText: 'OK'})),
      )

      const {error} = await captureOutput(async () => FlowsRunsExport.run(['--flow-id', 'missing']))

      expect(error?.message).to.contain('No flow found with id "missing"')
    })
  })
})
