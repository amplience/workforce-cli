import {input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {UpdatedFlow} from '../flows.service.js'
import FlowsUpdate from './update.command.js'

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
  let storedFiles: Record<string, string> = {}

  beforeEach(async () => {
    vi.clearAllMocks()

    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
    process.env.COLUMNS = '200'

    readFileMock.mockImplementation(async (path) => {
      const key = String(path)
      if (key in storedFiles) {
        return storedFiles[key]
      }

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
    storedFiles = {}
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

  it('decodes the escaped --flow flag before sending it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--flow', JSON.stringify('{"nodes":[]}')]))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({flow: '{"nodes":[]}', id: 'flow-1'})
  })

  it('errors when the --flow flag is not valid escaped JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--flow', '{not valid json']))

    expect(error?.message).to.contain('The --flow value is not valid escaped JSON')
  })

  it('errors when the --flow flag does not decode to a string', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--flow', '{"nodes":[]}']))

    expect(error?.message).to.contain('The --flow value must be an escaped JSON string')
  })

  it('prompts interactively when no optional flags are provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    inputMock
      .mockResolvedValueOnce('mock-flow-id')
      .mockResolvedValueOnce('Prompted label')
      .mockResolvedValueOnce('Prompted description')
      .mockResolvedValueOnce(JSON.stringify('{"nodes":[]}'))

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

  it('updates a flow from a file and does not prompt', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    storedFiles['./flow.json'] = JSON.stringify({
      description: 'From file description',
      flow: '{"nodes":[]}',
      id: 'flow-from-file',
      label: 'From file label',
    })
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--file', './flow.json']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      description: 'From file description',
      flow: '{"nodes":[]}',
      id: 'flow-from-file',
      label: 'From file label',
    })
  })

  it('errors when the file cannot be read', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    readFileMock.mockImplementation(async (path) => {
      if (String(path) === './missing.json') {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles as string
    })

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--file', './missing.json']))
    expect(error?.message).to.contain('Could not read flow file at "./missing.json"')
  })

  it('errors when the file is not valid JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    storedFiles['./flow.json'] = 'not json'

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--file', './flow.json']))
    expect(error?.message).to.contain('is not valid JSON')
  })

  it('errors when the file is missing required properties', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    storedFiles['./flow.json'] = JSON.stringify({id: 'flow-1', label: 'Only label'})

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--file', './flow.json']))
    expect(error?.message).to.contain('must contain "id", "label", "description" and "flow" string properties')
  })

  it('errors when --file is combined with other flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    storedFiles['./flow.json'] = JSON.stringify({
      description: 'd',
      flow: '{}',
      id: 'flow-1',
      label: 'l',
    })

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--file', './flow.json', '--id', 'flow-1']))
    expect(error?.message).to.contain('cannot also be provided when using')
  })
})
