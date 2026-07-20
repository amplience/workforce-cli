import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import FlowsImport from './import.command.js'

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
const confirmMock = vi.mocked(confirm)
const inputMock = vi.mocked(input)

const existingFlowId = 'flow-existing'

// Responds to the list query (used to discover existing flows) and to the
// create/update mutations based on the GraphQL operation in the request body.
function mockFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListContentFlows')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentFlows: {
                edges: [
                  {
                    node: {
                      createdDate: '2026-01-01T00:00:00.000Z',
                      description: 'Existing description',
                      flow: '{"nodes":[]}',
                      id: existingFlowId,
                      label: 'Existing label',
                      lastRunDate: null,
                      status: 'ACTIVE',
                      updatedDate: '2026-01-01T00:00:00.000Z',
                    },
                  },
                ],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('UpdateContentFlow')) {
      return {
        json: async () => ({data: {updateContentFlow: {id: existingFlowId}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {
      json: async () => ({data: {createContentFlow: {}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function makeJsonl(): string {
  return [
    {description: 'Existing description', flow: '{"nodes":[]}', id: existingFlowId, label: 'Existing label'},
    {description: 'New description', flow: '{"nodes":[]}', label: 'New label'},
  ]
    .map((flow) => JSON.stringify(flow))
    .join('\n')
}

function makeJsonArray(): string {
  return JSON.stringify([
    {description: 'Existing description', flow: '{"nodes":[]}', id: existingFlowId, label: 'Existing label'},
    {description: 'New description', flow: '{"nodes":[]}', label: 'New label'},
  ])
}

describe('flows import', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined
  let importFileContent: string

  beforeEach(async () => {
    vi.clearAllMocks()

    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
    process.env.COLUMNS = '200'
    importFileContent = makeJsonl()

    readFileMock.mockImplementation(async (path) => {
      // Anything other than the credentials file is the import file.
      if (!String(path).endsWith('credentials.json')) {
        return importFileContent
      }

      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    // By default, treat the --file value as a path that resolves to a file.
    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)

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
    const {error} = await captureOutput(async () => FlowsImport.run(['--file', './export.jsonl', '--replace']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new flows and updates existing ones with --replace', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {stderr, stdout} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.jsonl', '--replace', '--force']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Importing 2 flows from "./export.jsonl"...



        ┌────────────────┬───┐
        │ Import summary │   │
        ├────────────────┼───┤
        │ Total          │ 2 │
        ├────────────────┼───┤
        │ Created        │ 1 │
        ├────────────────┼───┤
        │ Updated        │ 1 │
        ├────────────────┼───┤
        │ Skipped        │ 0 │
        ├────────────────┼───┤
        │ Failed         │ 0 │
        └────────────────┴───┘
      "
    `)
    expect(stderr).to.contain('[50%] Updating flow "flow-existing"')
    expect(stderr).to.contain('[100%] Creating flow "New label"')
    expect(confirmMock).not.toHaveBeenCalled()
  })

  it('imports flows from a JSON array file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    importFileContent = makeJsonArray()
    mockFetch()

    const {stderr, stdout} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.json', '--replace', '--force']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Importing 2 flows from "./export.json"...



        ┌────────────────┬───┐
        │ Import summary │   │
        ├────────────────┼───┤
        │ Total          │ 2 │
        ├────────────────┼───┤
        │ Created        │ 1 │
        ├────────────────┼───┤
        │ Updated        │ 1 │
        ├────────────────┼───┤
        │ Skipped        │ 0 │
        ├────────────────┼───┤
        │ Failed         │ 0 │
        └────────────────┴───┘
      "
    `)
    expect(stderr).to.contain('[50%] Updating flow "flow-existing"')
    expect(stderr).to.contain('[100%] Creating flow "New label"')
  })

  it('imports flows from the raw file contents passed to --file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    // The value does not resolve to a file, so it is treated as the contents.
    statMock.mockRejectedValue(Object.assign(new Error('ENOENT'), {code: 'ENOENT'}))
    mockFetch()

    const {stderr, stdout} = await captureOutput(async () =>
      FlowsImport.run(['--file', makeJsonl(), '--replace', '--force']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Importing 2 flows from the provided contents...



        ┌────────────────┬───┐
        │ Import summary │   │
        ├────────────────┼───┤
        │ Total          │ 2 │
        ├────────────────┼───┤
        │ Created        │ 1 │
        ├────────────────┼───┤
        │ Updated        │ 1 │
        ├────────────────┼───┤
        │ Skipped        │ 0 │
        ├────────────────┼───┤
        │ Failed         │ 0 │
        └────────────────┴───┘
      "
    `)
    expect(stderr).to.contain('[50%] Updating flow "flow-existing"')
    expect(stderr).to.contain('[100%] Creating flow "New label"')
    // The contents should not be read from disk when passed inline.
    const readImportFile = readFileMock.mock.calls.some(([path]) => !String(path).endsWith('credentials.json'))
    expect(readImportFile).toBe(false)
  })

  it('skips existing flows when --replace is not set', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()

    const {stderr, stdout} = await captureOutput(async () =>
      FlowsImport.run(['--file', './export.jsonl', '--no-replace', '--force']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "Importing 2 flows from "./export.jsonl"...



        ┌────────────────┬───┐
        │ Import summary │   │
        ├────────────────┼───┤
        │ Total          │ 2 │
        ├────────────────┼───┤
        │ Created        │ 1 │
        ├────────────────┼───┤
        │ Updated        │ 0 │
        ├────────────────┼───┤
        │ Skipped        │ 1 │
        ├────────────────┼───┤
        │ Failed         │ 0 │
        └────────────────┴───┘
      "
    `)
    expect(stderr).to.contain('[50%] Skipping existing flow "flow-existing" (use --replace to overwrite)')
    expect(stderr).to.contain('[100%] Creating flow "New label"')

    // No update mutation should have been sent for the existing flow.
    const sentUpdate = fetchMock.mock.calls.some(([, init]) =>
      (JSON.parse((init as {body: string}).body) as {query: string}).query.includes('UpdateContentFlow'),
    )
    expect(sentUpdate).toBe(false)
  })

  it('prompts for the file and replace flags when they are not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    inputMock.mockResolvedValueOnce('./export.jsonl')
    // First confirm is the replace prompt, second is the proceed confirmation.
    confirmMock.mockResolvedValueOnce(true).mockResolvedValueOnce(true)

    await captureOutput(async () => FlowsImport.run([]))

    expect(inputMock).toHaveBeenCalledOnce()
    expect(confirmMock).toHaveBeenCalledTimes(2)
  })

  it('prompts to confirm before importing and aborts when declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const fetchMock = mockFetch()
    confirmMock.mockResolvedValueOnce(false)

    const {error} = await captureOutput(async () => FlowsImport.run(['--file', './export.jsonl', '--replace']))

    expect(confirmMock).toHaveBeenCalledWith({
      default: true,
      message: 'You are about to create 1 and update 1 flows. Are you sure?',
    })
    expect(error?.message).to.contain('Aborted')

    // Nothing should have been created or updated.
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is set', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    await captureOutput(async () => FlowsImport.run(['--file', './export.jsonl', '--replace', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
  })

  it('errors when the import file cannot be read', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    readFileMock.mockImplementation(async (path) => {
      if (String(path).endsWith('credentials.json')) {
        return storedProfiles as string
      }

      throw new Error('ENOENT')
    })

    const {error} = await captureOutput(async () => FlowsImport.run(['--file', './missing.jsonl', '--replace']))
    expect(error?.message).to.contain('Could not read file at "./missing.jsonl"')
  })
})
