import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun, PageInfo} from '../../../../types/flows.js'

import FlowsRunsList from './list.command.js'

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

const sampleRun: FlowRun = {
  attributes: [{key: 'priority', value: 'high'}],
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'run-1',
  label: 'Launch campaign',
  status: 'COMPLETED',
  tags: ['campaign', 'q1'],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('flows runs list', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
    process.env.COLUMNS = '200'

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
    process.env.COLUMNS = originalColumns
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
        ┌────────────────────────────┬────────────────────────┬────────────────┬──────────────────────────┬──────────────────────────┬────────────────────┐
        │             ID             │         Label          │     Status     │         Created          │         Updated          │        Tags        │
        ├────────────────────────────┼────────────────────────┼────────────────┼──────────────────────────┼──────────────────────────┼────────────────────┤
        │ run-1                      │ Launch campaign        │ COMPLETED      │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │ campaign, q1       │
        └────────────────────────────┴────────────────────────┴────────────────┴──────────────────────────┴──────────────────────────┴────────────────────┘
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
})
