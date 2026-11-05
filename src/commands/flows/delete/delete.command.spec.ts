import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import FlowsDelete from './delete.command.js'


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

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

type GraphqlBody = {query: string; variables: Record<string, unknown>}

function jsonResponse(body: unknown) {
  return {json: async () => body, ok: true, status: 200, statusText: 'OK'}
}

function mockFlowApi(
  options: {deleted?: boolean; flow?: null | {id: string; status: string}; hubId?: string} = {},
): void {
  const {deleted = true, flow = {id: 'flow-1', status: 'DISABLED'}, hubId = 'hub-123'} = options
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as GraphqlBody
    if (query.includes('GetContentFlow')) return jsonResponse({data: {node: flow && {...flow, cmsHub: {id: hubId}}}})
    if (query.includes('setContentFlowStatus')) return jsonResponse({data: {setContentFlowStatus: true}})
    return jsonResponse({data: {deleteContentFlow: deleted}})
  })
  vi.stubGlobal('fetch', fetchMock)
}

function sentRequests(): GraphqlBody[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body) as GraphqlBody)
}

function mutationRequests(): GraphqlBody[] {
  return sentRequests().filter((request) => request.query.trimStart().startsWith('mutation'))
}

describe('flows delete', () => {
  let storedProfiles: string | undefined

  beforeEach(async () => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)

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
    const {error} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('deletes a flow with the id flag', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi()

    const {stdout} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(stdout).toEqual('Deleted flow "flow-1"\n')
    expect(inputMock).not.toHaveBeenCalled()

    expect(mutationRequests()).toHaveLength(1)
    expect(mutationRequests()[0].variables).to.deep.equal({id: 'flow-1'})
  })

  it('prompts interactively when the id flag is not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: {id: 'prompted-flow-id', status: 'DISABLED'}})

    inputMock.mockResolvedValueOnce('prompted-flow-id')

    await captureOutput(async () => FlowsDelete.run([]))

    expect(inputMock).toHaveBeenCalledTimes(1)

    expect(sentRequests()[0].variables).to.deep.equal({id: 'prompted-flow-id'})
    expect(mutationRequests()[0].variables).to.deep.equal({id: 'prompted-flow-id'})
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi()

    const {result} = await captureOutput<{deleted: boolean; disabled: boolean; id: string}>(async () =>
      FlowsDelete.run(['--id', 'flow-1', '--json']),
    )

    expect(result).toMatchInlineSnapshot(`
      {
        "deleted": true,
        "disabled": false,
        "id": "flow-1",
      }
    `)
  })

  it('reports that the flow was not deleted when the mutation returns false', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({deleted: false})

    const {stdout} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(stdout).toEqual('Flow "flow-1" was not deleted\n')
  })

  it('aborts without deleting when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi()
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(mutationRequests()).toHaveLength(0)
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi()

    const {stdout} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(stdout).toEqual('Deleted flow "flow-1"\n')
  })

  it('errors instead of prompting for the id when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsDelete.run(['--force']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('The --id flag is required when using --force')
  })

  it('errors without prompting when the flow does not exist', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: null})

    const {error} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(error?.message).to.contain('Flow "flow-1" does not exist on the hub assigned to profile "dev"')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(mutationRequests()).toHaveLength(0)
  })

  it('warns that an enabled flow will be disabled, then disables and deletes it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: {id: 'flow-1', status: 'ENABLED'}})

    const {stdout} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({message: 'Flow "flow-1" is enabled. Disable and delete it?'}),
    )
    const mutations = mutationRequests()
    expect(mutations.map((request) => request.variables)).toEqual([
      {input: {id: 'flow-1', status: 'DISABLED'}},
      {id: 'flow-1'},
    ])
    expect(stdout).toEqual('Deleted flow "flow-1"\n')
  })

  it.each(['DISABLED', 'QUARANTINED'])('deletes a %s flow without changing its status', async (status) => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: {id: 'flow-1', status}})

    await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({message: 'Are you sure you want to delete flow "flow-1"?'}),
    )
    expect(mutationRequests().some((request) => request.query.includes('setContentFlowStatus'))).toBe(false)
  })

  it('disables and deletes an enabled flow without prompting when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: {id: 'flow-1', status: 'ENABLED'}})

    const {result} = await captureOutput<{deleted: boolean; disabled: boolean; id: string}>(async () =>
      FlowsDelete.run(['--id', 'flow-1', '--force', '--json']),
    )

    expect(confirmMock).not.toHaveBeenCalled()
    expect(result).toEqual({deleted: true, disabled: true, id: 'flow-1'})
  })

  it('does not disable an enabled flow when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({flow: {id: 'flow-1', status: 'ENABLED'}})
    confirmMock.mockResolvedValue(false)

    await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(mutationRequests()).toHaveLength(0)
  })

  it('reports that an enabled flow was disabled but not deleted', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({deleted: false, flow: {id: 'flow-1', status: 'ENABLED'}})

    const {stdout} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1']))

    expect(stdout).toEqual('Flow "flow-1" was disabled but not deleted\n')
  })

  it('errors without changing anything when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlowApi({hubId: 'hub-other'})

    const {error} = await captureOutput(async () => FlowsDelete.run(['--id', 'flow-1', '--force']))

    expect(error?.message).to.contain('Flow "flow-1" does not exist on the hub assigned to profile "dev"')
    expect(sentRequests()).toHaveLength(1)
    expect(mutationRequests()).toHaveLength(0)
  })
})
