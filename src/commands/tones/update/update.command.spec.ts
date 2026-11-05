import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {confirm, input} from '../../../lib/prompts.js'
import {fetchAllContentGenerationTones} from '../tones.service.js'
import TonesUpdate from './update.command.js'

vi.mock('../tones.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../tones.service.js')>()),
  fetchAllContentGenerationTones: vi.fn(async () => [{id: 'tone-1'}]),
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

function mockUpdatedTone(tone: Partial<Tone>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateContentGenerationTone: {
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
  description: 'Updated description',
  id: 'tone-1',
  label: 'Updated label',
}

describe('tones update', () => {
  let storedProfiles: string | undefined
  let exportedFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    statMock.mockImplementation(async (path) => {
      const value = String(path)
      if (value.startsWith('{')) {
        throw new Error('ENOENT')
      }

      return {isFile: () => true} as Awaited<ReturnType<typeof stat>>
    })

    vi.stubEnv('COLUMNS', '200')
    exportedFileContent = JSON.stringify({
      description: 'File description',
      id: 'tone-1',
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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => TonesUpdate.run(['--id', 'tone-1', '--label', 'New', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates a tone with flags and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTone(sampleTone)

    const {stdout} = await captureOutput(async () =>
      TonesUpdate.run(['--id', 'tone-1', '--label', 'Updated label', '--description', 'Updated description']),
    )

    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Updated label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Updated description │
        └───────────────┴─────────────────────┘
      "
    `)
  })

  it('sends the id, label and description as input', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTone(sampleTone)

    await captureOutput(async () =>
      TonesUpdate.run(['--id', 'tone-1', '--label', 'Updated label', '--description', 'Updated description']),
    )

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}

    expect(variables.input).toEqual({description: 'Updated description', id: 'tone-1', label: 'Updated label'})
  })

  it('errors when the label is missing under --force', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTone(sampleTone)

    const {error} = await captureOutput(async () =>
      TonesUpdate.run(['--id', 'tone-1', '--description', 'Updated description', '--force']),
    )
    expect(error?.message).to.contain('The --label flag is required when using --force')
  })

  it('errors when the description is missing under --force', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTone(sampleTone)

    const {error} = await captureOutput(async () =>
      TonesUpdate.run(['--id', 'tone-1', '--label', 'Updated label', '--force']),
    )
    expect(error?.message).to.contain('The --description flag is required when using --force')
  })

  it('updates a tone from a file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTone(sampleTone)

    const {stdout} = await captureOutput(async () => TonesUpdate.run(['--file', './tone.json']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌───────────────┬─────────────────────┐
        │ Tone of voice │                     │
        ├───────────────┼─────────────────────┤
        │ ID            │ tone-1              │
        ├───────────────┼─────────────────────┤
        │ Label         │ Updated label       │
        ├───────────────┼─────────────────────┤
        │ Description   │ Updated description │
        └───────────────┴─────────────────────┘
      "
    `)
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchAllContentGenerationTones).mockResolvedValueOnce([] as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => TonesUpdate.run(['--id', 'id-1', '--label', 'New label', '--description', 'New description', '--force']))

    expect(error?.message).to.contain('Tone of voice "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
