import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {GenericImportSummary} from '../../../types/import.js'

import {confirm} from '../../../lib/prompts.js'
import AIModelsImport from './import.command.js'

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

async function runImport(argv: string[]): Promise<GenericImportSummary> {
  const result = await AIModelsImport.run([...argv, '--log-file', '/tmp/workforce-cli-ai-models-import.log'])
  return result
}

const enabledModelId = 'model-enabled'
const disabledModelId = 'model-disabled'

type FetchCall = [string, {body: string}]

// Responds to the list query (used to discover the hub's models by id) and to
// the enable/disable mutations based on the GraphQL operation in the body.
function mockFetch(): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('GetContentGenerationModels')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentGenerationModels: [
                {enabled: true, model: {id: enabledModelId, label: 'Enabled model'}},
                {enabled: false, model: {id: disabledModelId, label: 'Disabled model'}},
              ],
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('EnableContentGenerationModel')) {
      return {
        json: async () => ({data: {enableContentGenerationModel: true}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {
      json: async () => ({data: {disableContentGenerationModel: true}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

// Enable the currently-disabled model, disable the currently-enabled model,
// and reference an unknown id that cannot be applied.
const importFile = [
  JSON.stringify({enabled: true, id: disabledModelId}),
  JSON.stringify({enabled: false, id: enabledModelId}),
  JSON.stringify({enabled: true, id: 'model-unknown'}),
].join('\n')

describe('ai-models import', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)

    statMock.mockImplementation(async () => ({isFile: () => true}) as Awaited<ReturnType<typeof stat>>)

    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => runImport(['--file', './models.jsonl', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('enables and disables models and skips unknown ids', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      runImport(['--file', './models.jsonl', '--force']),
    )

    // Enable + disable both map to the framework's 'updated' action; an id not on
    // the hub is skipped with a reason (not a hard failure).
    expect(result?.counts.updated).to.equal(2)
    expect(result?.counts.skipped).to.equal(1)
    expect(result?.counts.failed).to.equal(0)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('EnableContentGenerationModel'))).toBe(true)
    expect(bodies.some((body) => body.includes('DisableContentGenerationModel'))).toBe(true)
  })

  it('leaves models unchanged when their state already matches', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return [
          JSON.stringify({enabled: true, id: enabledModelId}),
          JSON.stringify({enabled: false, id: disabledModelId}),
        ].join('\n')
      }

      return storedProfiles as string
    })

    const {result, stderr, stdout} = await captureOutput<GenericImportSummary>(async () =>
      runImport(['--file', './models.jsonl', '--force']),
    )

    expect(stderr).to.contain('already enabled on this hub')
    expect(stderr).to.contain('already disabled on this hub')
    expect(stdout).not.to.contain('Entities skipped')
    expect(result?.counts.skipped).to.equal(2)
    expect(result?.counts.updated).to.equal(0)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('EnableContentGenerationModel'))).toBe(false)
    expect(bodies.some((body) => body.includes('DisableContentGenerationModel'))).toBe(false)
  })

  it('makes no mutations in dry-run mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      runImport(['--file', './models.jsonl', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.updated).to.equal(2)
    expect(confirmMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('EnableContentGenerationModel'))).toBe(false)
    expect(bodies.some((body) => body.includes('DisableContentGenerationModel'))).toBe(false)
  })

  it('errors when the file contains no configurations', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return '[]'
      }

      return storedProfiles as string
    })

    const {error} = await captureOutput(async () => runImport(['--file', './models.json', '--force']))
    expect(error?.message).to.contain('No AI model configurations found')
  })
})
