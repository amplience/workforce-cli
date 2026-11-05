import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import FlowsEnable from './enable.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const confirmMock = vi.mocked(confirm)
const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)

type GraphqlBody = {query: string; variables: Record<string, unknown>}

function jsonResponse(body: unknown) {
  return {json: async () => body, ok: true, status: 200, statusText: 'OK'}
}

function mockFlowApi(options: {flow?: null | {id: string; status: string}; flowHubId?: string; updated?: boolean} = {}): void {
  const hubId = 'hub-123'
  const {flow = {id: 'flow-1', status: 'DISABLED'}, flowHubId = hubId, updated = true} = options
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as GraphqlBody
    if (query.includes('GetContentFlow')) return jsonResponse({data: {node: flow && {...flow, cmsHub: {id: flowHubId}}}})
    return jsonResponse({data: {setContentFlowStatus: updated}})
  })
  vi.stubGlobal('fetch', fetchMock)
}

function mutationRequests(): GraphqlBody[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls
    .map(([, init]) => JSON.parse((init as {body: string}).body) as GraphqlBody)
    .filter((request) => request.query.trimStart().startsWith('mutation'))
}

describe('flows enable', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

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
    storedProfiles = undefined
    const {error} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('enables a disabled flow', async () => {
    mockFlowApi()

    const {error, stdout} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(error).toBeUndefined()
    expect(stdout).toContain('Enabled flow "flow-1"')
    expect(mutationRequests()).toHaveLength(1)
    expect(mutationRequests()[0].variables).toEqual({input: {id: 'flow-1', status: 'ENABLED'}})
  })

  it('does nothing when the flow is already enabled', async () => {
    mockFlowApi({flow: {id: 'flow-1', status: 'ENABLED'}})

    const {error, stdout} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(error).toBeUndefined()
    expect(stdout).toContain('Flow "flow-1" is already enabled')
    expect(mutationRequests()).toHaveLength(0)
  })

  it('enables a quarantined flow', async () => {
    mockFlowApi({flow: {id: 'flow-1', status: 'QUARANTINED'}})

    await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(mutationRequests()).toHaveLength(1)
  })

  it('errors when the flow does not exist', async () => {
    mockFlowApi({flow: null})

    const {error} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(error?.message).to.contain('Flow "flow-1" does not exist on the hub assigned to profile "dev"')
    expect(mutationRequests()).toHaveLength(0)
  })

  it('errors when the flow belongs to another hub', async () => {
    mockFlowApi({flowHubId: 'other-hub'})

    const {error} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(error?.message).to.contain('Flow "flow-1" does not exist on the hub assigned to profile "dev"')
    expect(mutationRequests()).toHaveLength(0)
  })

  it('errors when the API does not confirm the change', async () => {
    mockFlowApi({updated: false})

    const {error} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(error?.message).to.contain('Failed to set flow "flow-1" to ENABLED')
  })

  it('prompts for the id when the flag is omitted', async () => {
    mockFlowApi()
    inputMock.mockResolvedValue('flow-1')

    const {stdout} = await captureOutput(async () => FlowsEnable.run([]))

    expect(inputMock).toHaveBeenCalled()
    expect(stdout).toContain('Enabled flow "flow-1"')
  })

  it('does not change the flow when the confirmation is declined', async () => {
    mockFlowApi({flow: {id: 'flow-1', status: 'DISABLED'}})
    confirmMock.mockResolvedValue(false)

    await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1']))

    expect(mutationRequests()).toHaveLength(0)
  })

  it('returns the result under --json', async () => {
    mockFlowApi()

    const {stdout} = await captureOutput(async () => FlowsEnable.run(['--id', 'flow-1', '--json']))

    expect(JSON.parse(stdout)).toEqual({changed: true, id: 'flow-1', status: 'ENABLED'})
  })
})
