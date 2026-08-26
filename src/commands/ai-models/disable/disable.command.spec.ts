import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import AIModelsDisable from './disable.command.js'

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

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
const confirmMock = vi.mocked(confirm)

function mockDisable(result: boolean): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        disableContentGenerationModel: result,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('ai-models disable', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)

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
    const {error} = await captureOutput(async () => AIModelsDisable.run(['--id', 'model-1', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('disables an AI model', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDisable(true)

    const {stdout} = await captureOutput(async () => AIModelsDisable.run(['--id', 'model-1', '--force']))
    expect(stdout).to.contain('Disabled model "model-1"')
  })

  it('reports when the model was not disabled', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDisable(false)

    const {stdout} = await captureOutput(async () => AIModelsDisable.run(['--id', 'model-1', '--force']))
    expect(stdout).to.contain('Model "model-1" was not disabled')
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDisable(true)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => AIModelsDisable.run(['--id', 'model-1']))
    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
  })
})
