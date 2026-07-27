import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {confirm, input} from '../../../lib/prompts.js'
import TonesCreate from './create.command.js'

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

function mockCreatedTone(tone: Partial<Tone>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        createContentGenerationTone: {
          description: tone.description,
          id: tone.id,
          label: tone.label,
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleTone: Tone = {
  description: 'Created description',
  id: 'tone-1',
  label: 'Created label',
}

describe('tones create', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined
  let exportedFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // By default treat path-like --file values as existing files so
    // resolveFlagFile reads their contents via readFileMock. Inline JSON values
    // (starting with `{`) are treated as raw contents rather than paths.
    statMock.mockImplementation(async (path) => {
      const value = String(path)
      if (value.startsWith('{')) {
        throw new Error('ENOENT')
      }

      return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
    })

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    exportedFileContent = JSON.stringify({
      description: 'File description',
      label: 'File label',
    })

    readFileMock.mockImplementation(async (filePath) => {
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
      TonesCreate.run(['--label', 'New', '--description', 'Desc', '--force']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a tone with flags and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTone(sampleTone)

    const {stdout} = await captureOutput(async () =>
      TonesCreate.run(['--label', 'Created label', '--description', 'Created description']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Created label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Created description │
        └───────────────┴─────────────────────┘
      "
    `)
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('sends the label, description and hub id as variables', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTone(sampleTone)

    await captureOutput(async () =>
      TonesCreate.run(['--label', 'Created label', '--description', 'Created description']),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}

    expect(variables.input).toEqual({
      cmsHubId: 'hub-123',
      description: 'Created description',
      label: 'Created label',
    })
  })

  it('creates a tone from an exported file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTone(sampleTone)

    const {stdout} = await captureOutput(async () => TonesCreate.run(['--file', './tone.json']))

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Created label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Created description │
        └───────────────┴─────────────────────┘
      "
    `)
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTone(sampleTone)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      TonesCreate.run(['--label', 'Created label', '--description', 'Created description']),
    )

    expect(error?.message).to.contain('Aborted')
  })
})
