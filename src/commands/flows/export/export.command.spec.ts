import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import FlowsExport from './export.command.js'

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

type Page = {
  endCursor?: null | string
  flows: Flow[]
  hasNextPage?: boolean
}

function mockPages(pages: Page[]): void {
  const fetchMock = vi.fn()
  for (const page of pages) {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({
        data: {
          node: {
            contentFlows: {
              edges: page.flows.map((flow) => ({node: flow})),
              pageInfo: {
                endCursor: page.endCursor ?? null,
                hasNextPage: page.hasNextPage ?? false,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
}

function makeFlow(id: string): Flow {
  return {
    createdDate: '2026-01-01T00:00:00.000Z',
    description: `Description ${id}`,
    flow: 'approval',
    id,
    label: `Flow ${id}`,
    lastRunDate: '2026-01-03T00:00:00.000Z',
    status: 'ACTIVE',
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

describe('flows export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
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
    const {error} = await captureOutput(async () => FlowsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsExport.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('paginates through all flows', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([
      {endCursor: 'cursor-1', flows: [makeFlow('flow-1')], hasNextPage: true},
      {flows: [makeFlow('flow-2')]},
    ])

    const {result} = await captureOutput<Flow[]>(async () => FlowsExport.run([]))

    expect(result?.map((flow) => flow.id)).to.deep.equal(['flow-1', 'flow-2'])

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
    const {variables} = JSON.parse(secondInit.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1'})
  })

  it('outputs newline-delimited JSON by default', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{flows: [makeFlow('flow-1'), makeFlow('flow-2')]}])

    const {stdout} = await captureOutput(async () => FlowsExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect((JSON.parse(lines[0]) as Flow).id).to.equal('flow-1')
    expect((JSON.parse(lines[1]) as Flow).id).to.equal('flow-2')
  })

  it('outputs a JSON array with --output json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{flows: [makeFlow('flow-1'), makeFlow('flow-2')]}])

    const {stdout} = await captureOutput(async () => FlowsExport.run(['--output', 'json']))

    const parsed = JSON.parse(stdout) as Flow[]
    expect(parsed.map((flow) => flow.id)).to.deep.equal(['flow-1', 'flow-2'])
  })
})
