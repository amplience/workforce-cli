import {Config} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow, PageInfo} from '../../../lib/flows.js'

import FlowsList from './list.command.js'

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

function mockFlows(flows: Flow[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentFlows: {
            edges: flows.map((flow) => ({node: flow})),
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

const sampleFlow: Flow = {
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'Approve and publish marketing content',
  flow: 'approval',
  id: 'flow-1',
  label: 'Marketing approval',
  lastRunDate: '2026-01-03T00:00:00.000Z',
  status: 'ACTIVE',
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('flows list', () => {
  let config: Config
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(async () => {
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

    config = await Config.load({root: process.cwd()})
  })

  afterEach(() => {
    process.env.COLUMNS = originalColumns
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => FlowsList.run([], config))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsList.run([], config))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists flows in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlows([sampleFlow])

    const {stdout} = await captureOutput(async () => FlowsList.run([], config))
    expect(stdout).to.contain('flow-1')
    expect(stdout).to.contain('Marketing approval')
    expect(stdout).to.contain('ACTIVE')
  })

  it('reports when there are no flows', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlows([])

    const {stdout} = await captureOutput(async () => FlowsList.run([], config))
    expect(stdout).to.contain('No flows found.')
  })

  it('passes pagination flags to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlows([sampleFlow])

    await captureOutput(async () => FlowsList.run(['--first', '5', '--after', 'cursor-1'], config))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', first: 5, hubId: 'hub-123'})
  })

  it('returns the page as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlows([sampleFlow], {endCursor: 'cursor-2', hasNextPage: true})

    const {result} = await captureOutput<{flows: Flow[]; pageInfo: PageInfo}>(async () =>
      FlowsList.run(['--json'], config),
    )

    expect(result?.flows).to.deep.equal([sampleFlow])
    expect(result?.pageInfo.hasNextPage).to.equal(true)
    expect(result?.pageInfo.endCursor).to.equal('cursor-2')
  })
})
