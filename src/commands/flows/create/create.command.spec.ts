import {input} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import FlowsCreate from './create.command.js'
import {CreatedFlow} from './create.service.js'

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
  let originalColumns: string | undefined
  let storedProfiles: string | undefined
  let exportedFileContent: string

  beforeEach(async () => {
    vi.clearAllMocks()

    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
    process.env.COLUMNS = '200'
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
    process.env.COLUMNS = originalColumns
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

  it('errors when the default profile has no hub assigned', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    mockCreatedFlow(sampleFlow)

    const {error} = await captureOutput(async () =>
      FlowsCreate.run(['--label', 'New', '--description', 'Desc', '--flow', '{"nodes":[]}']),
    )
    expect(error?.message).to.contain('does not have a hub assigned')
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

    inputMock
      .mockResolvedValueOnce('Prompted label')
      .mockResolvedValueOnce('Prompted description')
      .mockResolvedValueOnce(escapedFlow)

    await captureOutput(async () => FlowsCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(3)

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

    expect(error?.message).to.contain('Could not read flow file at "./missing.json"')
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
})
