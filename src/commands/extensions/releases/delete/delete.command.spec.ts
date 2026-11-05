import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../../lib/prompts.js'
import {fetchExtensionRelease} from '../get/get.service.js'
import ExtensionsReleasesDelete from './delete.command.js'

vi.mock('../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../get/get.service.js')>()),
  fetchExtensionRelease: vi.fn(async (_token: string, id: string) => ({extension: {cmsHub: {id: 'hub-123'}, id: 'ext-1'}, id})),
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

vi.mock('../../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

function mockDeleteRelease(deleted: boolean): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        deleteExtensionRelease: deleted,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('extensions releases delete', () => {
  let storedProfiles: string | undefined

  beforeEach(async () => {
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
    const {error} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'rel-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('deletes a release with the id flag', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(true)

    const {stdout} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'rel-1']))

    expect(stdout).toEqual('Deleted release "rel-1"\n')
    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'rel-1'})
  })

  it('prompts interactively when the id flag is not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(true)

    inputMock.mockResolvedValueOnce('prompted-rel-id')

    await captureOutput(async () => ExtensionsReleasesDelete.run([]))

    expect(inputMock).toHaveBeenCalledTimes(1)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'prompted-rel-id'})
  })

  it('aborts without deleting when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(true)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'rel-1']))

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(true)

    const {stdout} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'rel-1', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(stdout).toEqual('Deleted release "rel-1"\n')
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(true)

    const {result} = await captureOutput<{deleted: boolean; id: string}>(async () =>
      ExtensionsReleasesDelete.run(['--id', 'rel-1', '--json']),
    )

    expect(result).toMatchInlineSnapshot(`
      {
        "deleted": true,
        "id": "rel-1",
      }
    `)
  })

  it('reports that the release was not deleted when the mutation returns false', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteRelease(false)

    const {stdout} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'rel-1']))

    expect(stdout).toEqual('Release "rel-1" was not deleted\n')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchExtensionRelease).mockResolvedValueOnce(({extension: {cmsHub: {id: 'hub-other'}, id: 'ext-1'}, id: 'id-1'}) as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => ExtensionsReleasesDelete.run(['--id', 'id-1', '--force']))

    expect(error?.message).to.contain('Extension release "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
