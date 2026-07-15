import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import {input} from '../../../lib/prompts.js'
import FlowsGet from './get.command.js'

vi.mock('../../../lib/prompts.js', () => ({
  input: vi.fn(),
}))

const inputMock = vi.mocked(input)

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

function mockFlow(flow: null | {id: string; label?: string; status?: string; title?: string}): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node:
          flow === null
            ? null
            : {
                id: flow.id,
                label: flow.label,
                status: flow.status,
                title: flow.title,
              },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleFlow = {id: 'flow-1', label: 'Marketing flow', status: 'ACTIVE', title: 'Marketing'}

describe('flows get', () => {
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
    const {error} = await captureOutput(async () => FlowsGet.run(['--id', 'flow-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets a flow and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlow(sampleFlow)

    const {stdout} = await captureOutput(async () => FlowsGet.run(['--id', 'flow-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────┬────────────────┐
        │    Flow     │                │
        ├─────────────┼────────────────┤
        │ ID          │ flow-1         │
        ├─────────────┼────────────────┤
        │ Label       │ Marketing flow │
        ├─────────────┼────────────────┤
        │ Description │                │
        ├─────────────┼────────────────┤
        │ Status      │ ACTIVE         │
        ├─────────────┼────────────────┤
        │ Created     │                │
        ├─────────────┼────────────────┤
        │ Updated     │                │
        ├─────────────┼────────────────┤
        │ Last Run    │                │
        └─────────────┴────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'flow-1'})
  })

  it('errors when no flow matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlow(null)

    const {error} = await captureOutput(async () => FlowsGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No flow found with id "missing"')
    expect(error?.message).to.contain('Run "workforce flows list"')
  })

  it('returns the flow as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlow(sampleFlow)

    const {result} = await captureOutput<Flow>(async () => FlowsGet.run(['--id', 'flow-1', '--json']))

    expect(result?.id).to.equal('flow-1')
    expect(result?.label).to.equal('Marketing flow')
    expect(result?.status).to.equal('ACTIVE')
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFlow(sampleFlow)
    inputMock.mockResolvedValueOnce('flow-1')

    const {stdout} = await captureOutput(async () => FlowsGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Id'})
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────┬────────────────┐
        │    Flow     │                │
        ├─────────────┼────────────────┤
        │ ID          │ flow-1         │
        ├─────────────┼────────────────┤
        │ Label       │ Marketing flow │
        ├─────────────┼────────────────┤
        │ Description │                │
        ├─────────────┼────────────────┤
        │ Status      │ ACTIVE         │
        ├─────────────┼────────────────┤
        │ Created     │                │
        ├─────────────┼────────────────┤
        │ Updated     │                │
        ├─────────────┼────────────────┤
        │ Last Run    │                │
        └─────────────┴────────────────┘
      "
    `)
  })
})
