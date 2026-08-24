import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {GenericImportSummary} from '../../../base-commands/import-base-command.js'

import {confirm} from '../../../lib/prompts.js'
import TonesImport from './import.command.js'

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
const originalRun = TonesImport.run.bind(TonesImport)

async function runWithLogFile(argv: string[]): Promise<GenericImportSummary> {
  const result = await originalRun([...argv, '--log-file', '/tmp/workforce-cli-tones-import.log', '--no-backup'])
  return result
}

const existingLabel = 'Existing tone'
const existingToneId = 'tone-existing'

type FetchCall = [string, {body: string}]

type ToneNode = {description: string; id: string; label: string}

const defaultExistingTones: ToneNode[] = [
  {description: 'Existing description', id: existingToneId, label: existingLabel},
]

// Responds to the list query (used to discover existing tones by label) and to
// the create/update mutations based on the GraphQL operation in the request body.
function mockFetch(existingTones: ToneNode[] = defaultExistingTones): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('GetContentGenerationTones')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentGenerationTones: {
                edges: existingTones.map((node) => ({node})),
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

    if (query.includes('UpdateContentGenerationTone')) {
      return {
        json: async () => ({data: {updateContentGenerationTone: {id: existingToneId}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {
      json: async () => ({data: {createContentGenerationTone: {id: 'tone-new'}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

const importFile = [
  JSON.stringify({description: 'A brand new voice', label: 'New tone'}),
  JSON.stringify({description: 'Updated existing description', label: existingLabel}),
].join('\n')

describe('tones import', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(TonesImport, 'run').mockImplementation(runWithLogFile as typeof TonesImport.run)
    confirmMock.mockResolvedValue(true)

    statMock.mockImplementation(async () => ({isFile: () => true}) as Awaited<ReturnType<typeof stat>>)

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return importFile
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
    vi.restoreAllMocks()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => TonesImport.run(['--file', './export.jsonl', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new tones and updates existing ones matched by label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      TonesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.skipped).to.equal(0)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('UpdateContentGenerationTone'))).toBe(true)
    expect(bodies.some((body) => body.includes('CreateContentGenerationTone'))).toBe(true)
  })

  it('updates existing tones matched by label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    await captureOutput(async () => TonesImport.run(['--file', './export.jsonl', '--force']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const calls = fetchMock.mock.calls as FetchCall[]
    const updateCall = calls.find(([, init]) => init.body.includes('UpdateContentGenerationTone'))

    expect(updateCall).toBeDefined()
    const {variables} = JSON.parse(updateCall![1].body) as {variables: {input: Record<string, unknown>}}
    // Matched by label, so the existing tone's id is used for the update.
    expect(variables.input).toEqual({
      description: 'Updated existing description',
      id: existingToneId,
      label: existingLabel,
    })
  })

  it('makes no mutations in dry-run mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      TonesImport.run(['--file', './export.jsonl', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(confirmMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateContentGenerationTone'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateContentGenerationTone'))).toBe(false)
  })

  it('ignores all tones sharing a label when it appears more than once in the import file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])

    const duplicateFile = [
      JSON.stringify({description: "Write as if you're 5 years old.", id: 'tone-a', label: 'Like a child'}),
      JSON.stringify({description: "Write as if you're 12 years old.", id: 'tone-b', label: 'Like a child'}),
    ].join('\n')

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return duplicateFile
      }

      return storedProfiles as string
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      TonesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateContentGenerationTone'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateContentGenerationTone'))).toBe(false)
  })

  it('ignores a tone whose label appears more than once in the live data', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([
      {description: "Write as if you're 5 years old.", id: 'tone-1', label: 'Like a child'},
      {description: "Write as if you're 12 years old.", id: 'tone-2', label: 'Like a child'},
    ])

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({description: "Write as if you're 5 years old.", label: 'Like a child'})
      }

      return storedProfiles as string
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      TonesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateContentGenerationTone'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateContentGenerationTone'))).toBe(false)
  })

  it('errors when the file contains no tones', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return '[]'
      }

      return storedProfiles as string
    })

    const {error} = await captureOutput(async () => TonesImport.run(['--file', './export.json', '--force']))
    expect(error?.message).to.contain('No tones found')
  })
})
