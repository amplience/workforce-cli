import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FlowRun} from '../../../../types/flows.js'

import FlowsRunsGet from './get.command.js'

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

function mockFlowRun(run: null | {id: string; label?: string; status?: string}): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node:
          run === null
            ? null
            : {
                id: run.id,
                label: run.label,
                status: run.status,
              },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleRun = {id: 'run-1', label: 'Launch campaign', status: 'COMPLETED'}

describe('flows runs get', () => {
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
    const {error} = await captureOutput(async () => FlowsRunsGet.run(['--id', 'run-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets a flow run and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRun(sampleRun)

    const {stdout} = await captureOutput(async () => FlowsRunsGet.run(['--id', 'run-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────┬─────────────────┐
        │   Run   │                 │
        ├─────────┼─────────────────┤
        │ ID      │ run-1           │
        ├─────────┼─────────────────┤
        │ Label   │ Launch campaign │
        ├─────────┼─────────────────┤
        │ Status  │ COMPLETED       │
        ├─────────┼─────────────────┤
        │ Created │                 │
        ├─────────┼─────────────────┤
        │ Updated │                 │
        ├─────────┼─────────────────┤
        │ Tags    │                 │
        └─────────┴─────────────────┘
      "
    `)
  })

  it('errors when no run matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRun(null)

    const {error} = await captureOutput(async () => FlowsRunsGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No flow run found with id "missing"')
    expect(error?.message).to.contain('Run "workforce flows runs list"')
  })

  it('passes the id to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRun(sampleRun)

    await captureOutput(async () => FlowsRunsGet.run(['--id', 'run-1']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'run-1'})
  })

  it('returns the run as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowRun(sampleRun)

    const {result} = await captureOutput<FlowRun>(async () => FlowsRunsGet.run(['--id', 'run-1', '--json']))

    expect(result?.id).to.equal('run-1')
    expect(result?.label).to.equal('Launch campaign')
    expect(result?.status).to.equal('COMPLETED')
  })
})
