import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import {confirm, input} from '../../../lib/prompts.js'
import {fetchContentFlow, UpdatedFlow} from '../flows.service.js'
import FlowsUpdate from './update.command.js'

vi.mock('../flows.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../flows.service.js')>()),
  fetchContentFlow: vi.fn(async () => ({cmsHub: {id: 'hub-123'}}) as Flow),
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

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
  let storedProfiles: string | undefined
  let storedFiles: Record<string, string> = {}

  beforeEach(async () => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // By default treat path-like --file/--flow values as existing files so
    // resolveFlagFile reads their contents via readFileMock. Inline JSON values
    // (starting with `{` or `"`) are treated as raw contents rather than paths.
    statMock.mockImplementation(async (path) => {
      const value = String(path)
      if (value.trim() === '' || value.startsWith('{') || value.startsWith('"')) {
        throw new Error('ENOENT')
      }

      return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
    })

    // Render the table wide enough that cell values are not wrapped.
    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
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

  it('reads the escaped --flow value from a file when it is a path', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    storedFiles['./flow.json'] = JSON.stringify('{"nodes":[]}')
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--flow', './flow.json']))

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

  it('omits blank prompt answers from the update', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    // Provide the id, then leave label, description and flow blank.
    inputMock
      .mockResolvedValueOnce('flow-1')
      .mockResolvedValueOnce('Prompted label')
      .mockResolvedValueOnce('   ')
      .mockResolvedValueOnce('')

    await captureOutput(async () => FlowsUpdate.run([]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    // Only the id and the non-blank label are sent.
    expect(variables).to.deep.equal({id: 'flow-1', label: 'Prompted label'})
  })

  it('does not prompt in non-interactive mode and sends only the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--force', '--no-input']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'flow-1'})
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
    expect(error?.message).to.contain('Could not read file at "./missing.json"')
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

  it('updates a flow when --file contains the raw JSON contents directly', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)
    // The value does not resolve to a file, so it is treated as raw contents.
    statMock.mockRejectedValue(new Error('ENOENT'))

    const rawContents = JSON.stringify({
      description: 'Raw description',
      flow: '{"nodes":[]}',
      id: 'flow-raw',
      label: 'Raw label',
    })

    await captureOutput(async () => FlowsUpdate.run(['--file', rawContents]))

    expect(readFileMock).not.toHaveBeenCalledWith(rawContents, 'utf8')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      description: 'Raw description',
      flow: '{"nodes":[]}',
      id: 'flow-raw',
      label: 'Raw label',
    })
  })

  it('aborts without updating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      FlowsUpdate.run(['--id', 'flow-1', '--label', 'Updated label']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedFlow(sampleFlow)

    await captureOutput(async () => FlowsUpdate.run(['--id', 'flow-1', '--label', 'Updated label', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('errors instead of prompting for the id when --no-input is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsUpdate.run(['--no-input']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('The --id flag is required')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchContentFlow).mockResolvedValueOnce({cmsHub: {id: 'hub-other'}} as Flow)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () =>
      FlowsUpdate.run(['--id', 'id-1', '--label', 'New label', '--force']),
    )

    expect(error?.message).to.contain('Flow "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
