import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, input} from '../../../lib/prompts.js'
import {fetchBrands} from '../brands.service.js'
import BrandsDelete from './delete.command.js'

vi.mock('../brands.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../brands.service.js')>()),
  fetchBrands: vi.fn(async () => [{id: 'brand-1'}, {id: 'prompted-brand-id'}]),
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

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

function mockDeleteBrand(deleted: boolean): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        deleteContentGenerationBrandVoice: deleted,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

describe('brands delete', () => {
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
    const {error} = await captureOutput(async () => BrandsDelete.run(['--id', 'brand-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('deletes a brand with the id flag', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(true)

    const {stdout} = await captureOutput(async () => BrandsDelete.run(['--id', 'brand-1']))

    expect(stdout).toEqual('Deleted brand "brand-1"\n')
    expect(inputMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'brand-1'})
  })

  it('prompts interactively when the id flag is not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(true)

    inputMock.mockResolvedValueOnce('prompted-brand-id')

    await captureOutput(async () => BrandsDelete.run([]))

    expect(inputMock).toHaveBeenCalledTimes(1)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.deep.equal({id: 'prompted-brand-id'})
  })

  it('aborts without deleting when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(true)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => BrandsDelete.run(['--id', 'brand-1']))

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('skips the confirmation prompt when --force is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(true)

    const {stdout} = await captureOutput(async () => BrandsDelete.run(['--id', 'brand-1', '--force']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(stdout).toEqual('Deleted brand "brand-1"\n')
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(true)

    const {result} = await captureOutput<{deleted: boolean; id: string}>(async () =>
      BrandsDelete.run(['--id', 'brand-1', '--json']),
    )

    expect(result).toMatchInlineSnapshot(`
      {
        "deleted": true,
        "id": "brand-1",
      }
    `)
  })

  it('reports that the brand was not deleted when the mutation returns false', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockDeleteBrand(false)

    const {stdout} = await captureOutput(async () => BrandsDelete.run(['--id', 'brand-1']))

    expect(stdout).toEqual('Brand "brand-1" was not deleted\n')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchBrands).mockResolvedValueOnce([] as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => BrandsDelete.run(['--id', 'id-1', '--force']))

    expect(error?.message).to.contain('Brand "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
