import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import {fetchAllContentGenerationTones} from '../tones.service.js'
import TonesDelete from './delete.command.js'

vi.mock('../tones.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../tones.service.js')>()),
  fetchAllContentGenerationTones: vi.fn(async () => [{id: 'tone-1'}]),
}))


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

function mockDelete(deleted: boolean): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        deleteContentGenerationTone: deleted,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('tones delete', () => {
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
    const {error} = await captureOutput(async () => TonesDelete.run(['--id', 'tone-1', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('deletes a tone', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDelete(true)

    const {stdout} = await captureOutput(async () => TonesDelete.run(['--id', 'tone-1', '--force']))
    expect(stdout).to.contain('Deleted tone "tone-1"')
  })

  it('reports when the tone was not deleted', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDelete(false)

    const {stdout} = await captureOutput(async () => TonesDelete.run(['--id', 'tone-1', '--force']))
    expect(stdout).to.contain('Tone "tone-1" was not deleted')
  })

  it('aborts when the confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDelete(true)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => TonesDelete.run(['--id', 'tone-1']))
    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchAllContentGenerationTones).mockResolvedValueOnce([] as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => TonesDelete.run(['--id', 'id-1', '--force']))

    expect(error?.message).to.contain('Tone of voice "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
