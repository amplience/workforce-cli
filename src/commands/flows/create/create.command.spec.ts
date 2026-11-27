import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import {CreatedFlow} from '../flows.service.js'
import FlowsCreate from './create.command.js'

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

function mockCreatedFlow(flow: Partial<CreatedFlow>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        createContentFlow: {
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

const sampleFlow: CreatedFlow = {
  description: 'Created description',
  flow: '{"nodes":[]}',
  id: 'flow-1',
  label: 'Created label',
}

// The raw flow JSON sent to the API once decoded.
const rawFlow = '{"nodes":[]}'
// The escaped JSON string a user passes to --flow.
const escapedFlow = JSON.stringify(rawFlow)

describe('flows create', () => {
  let storedProfiles: string | undefined
  let exportedFileContent: string

  beforeEach(async () => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // By default treat path-like --file/--flow values as existing files so
    // resolveFlagFile reads their contents via readFileMock. Inline JSON values
    // (starting with `{` or `"`) are treated as raw contents rather than paths.
    statMock.mockImplementation(async (path) => {
      const value = String(path)
      if (value.startsWith('{') || value.startsWith('"')) {
        throw new Error('ENOENT')
      }

      return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
    })

    // Render the table wide enough that cell values are not wrapped.
    vi.stubEnv('COLUMNS', '200')
    exportedFileContent = JSON.stringify({
      description: 'File description',
      flow: '{"nodes":[]}',
      label: 'File label',
    })

    readFileMock.mockImplementation(async (filePath) => {
      // Anything other than the credentials file is an exported flow file.
      if (!String(filePath).endsWith('credentials.json')) {
        return exportedFileContent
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
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      FlowsCreate.run(['--label', 'New', '--description', 'Desc', '--flow', '{"nodes":[]}']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a flow with flags and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {stdout} = await captureOutput(async () =>
      FlowsCreate.run(['--label', 'Created label', '--description', 'Created description', '--flow', escapedFlow]),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────┬─────────────────────┐
        │    Flow     │                     │
        ├─────────────┼─────────────────────┤
        │ ID          │ flow-1              │
        ├─────────────┼─────────────────────┤
        │ Label       │ Created label       │
        ├─────────────┼─────────────────────┤
        │ Description │ Created description │
        └─────────────┴─────────────────────┘
      "
    `)
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('decodes the escaped flow and sends the flag values as variables', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    await captureOutput(async () =>
      FlowsCreate.run(['--label', 'Created label', '--description', 'Created description', '--flow', escapedFlow]),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'Created description',
      flow: rawFlow,
      label: 'Created label',
    })
  })

  it('reads the escaped flow from a file when --flow is a path', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    readFileMock.mockImplementation(async (filePath) => {
      if (String(filePath).endsWith('credentials.json')) {
        return storedProfiles as string
      }

      return escapedFlow
    })

    await captureOutput(async () =>
      FlowsCreate.run(['--label', 'Created label', '--description', 'Created description', '--flow', './flow.json']),
    )

    expect(readFileMock).toHaveBeenCalledWith('./flow.json', 'utf8')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'Created description',
      flow: rawFlow,
      label: 'Created label',
    })
  })

  it('errors when --flow is not valid escaped JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {error} = await captureOutput(async () =>
      FlowsCreate.run([
        '--label',
        'Created label',
        '--description',
        'Created description',
        '--flow',
        '{not valid json',
      ]),
    )

    expect(error?.message).to.contain('The --flow value is not valid escaped JSON')
  })

  it('errors when --flow does not decode to a string', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {error} = await captureOutput(async () =>
      FlowsCreate.run(['--label', 'Created label', '--description', 'Created description', '--flow', rawFlow]),
    )

    expect(error?.message).to.contain('The --flow value must be an escaped JSON string')
  })

  it('creates a flow from an exported file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    await captureOutput(async () => FlowsCreate.run(['--file', './exported-flow.json']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'File description',
      flow: '{"nodes":[]}',
      label: 'File label',
    })
  })

  it('errors when --file is combined with --label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {error} = await captureOutput(async () =>
      FlowsCreate.run(['--file', './exported-flow.json', '--label', 'Created label']),
    )

    expect(error?.message).to.contain('cannot also be provided')
  })

  it('prompts interactively for fields not provided as flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    inputMock.mockResolvedValueOnce('Prompted label').mockResolvedValueOnce('Prompted description')

    await captureOutput(async () => FlowsCreate.run(['--flow', escapedFlow]))

    expect(inputMock).toHaveBeenCalledTimes(2)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'Prompted description',
      flow: rawFlow,
      label: 'Prompted label',
    })
  })

  it('errors when the exported file cannot be read', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    readFileMock.mockImplementation(async (filePath) => {
      if (String(filePath).endsWith('credentials.json')) {
        return storedProfiles as string
      }

      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
    })

    const {error} = await captureOutput(async () => FlowsCreate.run(['--file', './missing.json']))

    expect(error?.message).to.contain('Could not read file at "./missing.json"')
  })

  it('errors when the exported file is not valid JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)
    exportedFileContent = '{not valid json'

    const {error} = await captureOutput(async () => FlowsCreate.run(['--file', './exported-flow.json']))

    expect(error?.message).to.contain('is not valid JSON')
  })

  it('errors when the exported file is missing required properties', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)
    exportedFileContent = JSON.stringify({flow: '{"nodes":[]}'})

    const {error} = await captureOutput(async () => FlowsCreate.run(['--file', './exported-flow.json']))

    expect(error?.message).to.contain('must contain "label", "description" and "flow" string properties')
  })

  it('returns the created flow as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {result} = await captureOutput<CreatedFlow>(async () =>
      FlowsCreate.run([
        '--label',
        'Created label',
        '--description',
        'Created description',
        '--flow',
        escapedFlow,
        '--json',
      ]),
    )

    expect(result?.id).to.equal('flow-1')
    expect(result?.label).to.equal('Created label')
  })

  it('creates a flow when --file contains the raw JSON contents directly', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)
    // The value does not resolve to a file, so it is treated as raw contents.
    statMock.mockRejectedValue(new Error('ENOENT'))

    const rawContents = JSON.stringify({description: 'Raw description', flow: '{"nodes":[]}', label: 'Raw label'})

    await captureOutput(async () => FlowsCreate.run(['--file', rawContents]))

    expect(readFileMock).not.toHaveBeenCalledWith(rawContents, 'utf8')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({
      cmsHubId: 'hub-123',
      description: 'Raw description',
      flow: '{"nodes":[]}',
      label: 'Raw label',
    })
  })

  it('aborts without creating when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      FlowsCreate.run(['--label', 'Created label', '--description', 'Created description', '--flow', escapedFlow]),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    await captureOutput(async () =>
      FlowsCreate.run([
        '--label',
        'Created label',
        '--description',
        'Created description',
        '--flow',
        escapedFlow,
        '--force',
      ]),
    )

    expect(confirmMock).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledOnce()
  })

  it('errors instead of prompting for missing fields when --no-input is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsCreate.run(['--no-input']))

    expect(inputMock).not.toHaveBeenCalled()
    expect(error?.message).to.contain('The --label flag is required')
  })

  it('creates an empty flow when --flow is not provided, without prompting for it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    await captureOutput(async () => FlowsCreate.run(['--label', 'Empty', '--description', 'Desc']))

    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables.flow).to.equal('{"edges":[],"actions":[]}')
  })
})
