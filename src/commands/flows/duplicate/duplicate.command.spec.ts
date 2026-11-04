import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import {confirm, input} from '../../../lib/prompts.js'
import FlowsDuplicate from './duplicate.command.js'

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

const sourceFlow: Flow = {
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Original description',
  flow: '{"nodes":[]}',
  id: 'flow-1',
  label: 'Original label',
  lastRunDate: null,
  status: 'ENABLED',
  updatedDate: '2024-01-02T00:00:00Z',
}

type GraphqlBody = {query: string; variables: Record<string, unknown>}

function jsonResponse(data: unknown) {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

function mockApi(source: Flow | null = sourceFlow, sourceHubId = 'hub-123') {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query, variables} = JSON.parse(init.body) as GraphqlBody

    if (query.includes('createContentFlow')) {
      return jsonResponse({
        createContentFlow: {description: variables.description, id: 'flow-2', label: variables.label},
      })
    }

    if (query.includes('GetContentFlowHub')) {
      return jsonResponse({node: {cmsHub: {id: sourceHubId}}})
    }

    return jsonResponse({node: source})
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function createVariables(fetchMock: ReturnType<typeof mockApi>): Record<string, unknown> | undefined {
  const createCall = fetchMock.mock.calls
    .map(([, init]) => JSON.parse(init.body) as GraphqlBody)
    .find(({query}) => query.includes('createContentFlow'))
  return createCall?.variables
}

describe('flows duplicate', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    storedProfiles = undefined
    const {error} = await captureOutput(async () => FlowsDuplicate.run(['--id', 'flow-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('duplicates a flow with flags and renders the new flow', async () => {
    const fetchMock = mockApi()

    const {stdout} = await captureOutput(async () =>
      FlowsDuplicate.run(['--id', 'flow-1', '--label', 'New label', '--description', 'New description']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────┬─────────────────┐
        │    Flow     │                 │
        ├─────────────┼─────────────────┤
        │ ID          │ flow-2          │
        ├─────────────┼─────────────────┤
        │ Label       │ New label       │
        ├─────────────┼─────────────────┤
        │ Description │ New description │
        └─────────────┴─────────────────┘
      "
    `)
    expect(inputMock).not.toHaveBeenCalled()
    expect(createVariables(fetchMock)).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'New description',
      flow: sourceFlow.flow,
      label: 'New label',
    })
  })

  it('prompts for label and description with defaults from the source flow', async () => {
    const fetchMock = mockApi()
    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('Prompted description')

    await captureOutput(async () => FlowsDuplicate.run(['--id', 'flow-1']))

    expect(inputMock).toHaveBeenNthCalledWith(1, {default: 'Copy of Original label', message: 'Label'})
    expect(inputMock).toHaveBeenNthCalledWith(2, {default: 'Original description', message: 'Description'})
    expect(createVariables(fetchMock)).to.deep.include({description: 'Prompted description', label: 'Prompted label'})
  })

  it('prompts for the id when not provided', async () => {
    const fetchMock = mockApi()
    inputMock.mockResolvedValueOnce('flow-1')

    await captureOutput(async () => FlowsDuplicate.run(['--label', 'New label', '--description', 'New description']))

    expect(inputMock).toHaveBeenCalledWith({message: 'Flow ID'})
    expect(createVariables(fetchMock)).to.deep.include({flow: sourceFlow.flow})
  })

  it('uses the original description under --force when --description is omitted', async () => {
    const fetchMock = mockApi()

    await captureOutput(async () => FlowsDuplicate.run(['--id', 'flow-1', '--label', 'New label', '--force']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(confirmMock).not.toHaveBeenCalled()
    expect(createVariables(fetchMock)).to.deep.include({description: 'Original description', label: 'New label'})
  })

  it('errors under --force when --label is omitted', async () => {
    const fetchMock = mockApi()

    const {error} = await captureOutput(async () => FlowsDuplicate.run(['--id', 'flow-1', '--force']))

    expect(error?.message).to.contain('The --label flag is required when using --force')
    expect(createVariables(fetchMock)).to.equal(undefined)
  })

  it('errors when the source flow does not exist', async () => {
    const fetchMock = mockApi(null)

    const {error} = await captureOutput(async () =>
      FlowsDuplicate.run(['--id', 'missing', '--label', 'New label', '--force']),
    )

    expect(error?.message).to.contain('No flow found with id "missing"')
    expect(createVariables(fetchMock)).to.equal(undefined)
  })

  it('errors when the source flow belongs to another hub', async () => {
    const fetchMock = mockApi(sourceFlow, 'other-hub')

    const {error} = await captureOutput(async () =>
      FlowsDuplicate.run(['--id', 'flow-1', '--label', 'New label', '--force']),
    )

    expect(error?.message).to.contain('does not belong to the hub of the selected profile')
    expect(createVariables(fetchMock)).to.equal(undefined)
  })

  it('aborts without creating when confirmation is declined', async () => {
    const fetchMock = mockApi()
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      FlowsDuplicate.run(['--id', 'flow-1', '--label', 'New label', '--description', 'New description']),
    )

    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({message: 'Are you sure you want to duplicate flow "Original label" as "New label"?'}),
    )
    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(createVariables(fetchMock)).to.equal(undefined)
  })

  it('returns the created flow as JSON with --json', async () => {
    mockApi()

    const {stdout} = await captureOutput(async () =>
      FlowsDuplicate.run(['--id', 'flow-1', '--label', 'New label', '--force', '--json']),
    )

    expect(JSON.parse(stdout)).to.deep.equal({description: 'Original description', id: 'flow-2', label: 'New label'})
  })
})
