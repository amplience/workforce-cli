import {runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun, PageInfo} from '../../lib/flows.js'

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

describe('flows runs', () => {
  let home: string
  let originalColumns: string | undefined
  let originalHome: string | undefined
  let originalUserProfile: string | undefined

  beforeEach(async () => {
    originalHome = process.env.HOME
    originalUserProfile = process.env.USERPROFILE
    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
    process.env.COLUMNS = '200'
    home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-'))
    process.env.HOME = home
    process.env.USERPROFILE = home
  })

  afterEach(async () => {
    process.env.HOME = originalHome
    process.env.USERPROFILE = originalUserProfile
    process.env.COLUMNS = originalColumns
    vi.unstubAllGlobals()
    await rm(home, {force: true, recursive: true})
  })

  it('errors when no default profile is set', async () => {
    const {error} = await runCommand('flows runs')
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {error} = await runCommand('flows runs')
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists flow runs in a table', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockFlowRuns([sampleRun])

    const {stdout} = await runCommand('flows runs')
    expect(stdout).to.contain('run-1')
    expect(stdout).to.contain('Launch campaign')
    expect(stdout).to.contain('COMPLETED')
    expect(stdout).to.contain('campaign, q1')
  })

  it('reports when there are no flow runs', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockFlowRuns([])

    const {stdout} = await runCommand('flows runs')
    expect(stdout).to.contain('No flow runs found.')
  })

  it('passes pagination flags to the API', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockFlowRuns([sampleRun])

    await runCommand('flows runs --first 5 --after cursor-1')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', first: 5, hubId: 'hub-123'})
  })

  it('returns the page as JSON', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockFlowRuns([sampleRun], {endCursor: 'cursor-2', hasNextPage: true})

    const {result} = await runCommand<{pageInfo: PageInfo; runs: FlowRun[]}>('flows runs --json')

    expect(result?.runs).to.deep.equal([sampleRun])
    expect(result?.pageInfo.hasNextPage).to.equal(true)
    expect(result?.pageInfo.endCursor).to.equal('cursor-2')
  })
})
