import {input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import FlowsUpdate from './update.command.js'
import {UpdatedFlow} from './update.service.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('@inquirer/prompts', () => ({
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)

function mockUpdatedFlow(flow: Partial<UpdatedFlow>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateContentFlow: {
          description: flow.description,
          flow: flow.flow,
          id: flow.id,
          label: flow.label,
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleFlow: UpdatedFlow = {
  description: 'Updated description',
  flow: '{"nodes":[]}',
  id: 'flow-1',
  label: 'Updated label',
}

describe('flows update', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(async () => {
    vi.clearAllMocks()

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
    const {error} = await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates a flow with flags and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    const {stdout} = await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--label', 'Updated label']))

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────┬─────────────────────┐
        │    Flow     │                     │
        ├─────────────┼─────────────────────┤
        │ ID          │ flow-1              │
        ├─────────────┼─────────────────────┤
        │ Label       │ Updated label       │
        ├─────────────┼─────────────────────┤
        │ Description │ Updated description │
        └─────────────┴─────────────────────┘
      "
    `)
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('sends only the provided flags as variables', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--label', 'Updated label']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'flow-1', label: 'Updated label'})
  })

  it('prompts interactively when no optional flags are provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    inputMock
      .mockResolvedValueOnce('mock-flow-id')
      .mockResolvedValueOnce('Prompted label')
      .mockResolvedValueOnce('Prompted description')
      .mockResolvedValueOnce('{"nodes":[]}')

    await captureOutput(async () => FlowsUpdate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(4)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      description: 'Prompted description',
      flow: '{"nodes":[]}',
      id: 'mock-flow-id',
      label: 'Prompted label',
    })
  })

  it('does not prompt when at least one optional flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--description', 'Only description']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({description: 'Only description', id: 'flow-1'})
  })

  it('returns the updated flow as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    const {result} = await captureOutput<UpdatedFlow>(async () =>
      FlowsUpdate.run(['--id', 'flow-1', '--label', 'Updated label', '--json']),
    )

    expect(result?.id).to.equal('flow-1')
    expect(result?.label).to.equal('Updated label')
  })
})
