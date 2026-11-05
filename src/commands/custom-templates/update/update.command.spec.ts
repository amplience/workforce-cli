import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {confirm, input} from '../../../lib/prompts.js'
import {fetchCustomTemplate} from '../get/get.service.js'
import CustomTemplatesUpdate from './update.command.js'

vi.mock('../get/get.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../get/get.service.js')>()),
  fetchCustomTemplate: vi.fn(async (_token: string, id: string) => ({cmsHub: {id: 'hub-123'}, id})),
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

const updated: CustomTemplate = {
  category: 'General Purpose',
  cmsHub: {id: 'hub-123', label: 'Hub label', name: 'hub-name'},
  configuration: {inputFields: [], instructions: 'Do the thing'},
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'Updated description',
  id: 'tmpl-1',
  imageUrl: null,
  inputSchema: {},
  label: 'Updated label',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

function mockUpdatedTemplate(template: CustomTemplate): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        updateContentGenerationBriefTemplate: template,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

function requestInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

describe('custom-templates update', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => CustomTemplatesUpdate.run(['--id', 'tmpl-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('updates a single field from flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    await captureOutput(async () => CustomTemplatesUpdate.run(['--id', 'tmpl-1', '--label', 'Updated label']))

    expect(requestInput()).to.deep.equal({id: 'tmpl-1', label: 'Updated label'})
  })

  it('updates from a --file body, converting input fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    const file = JSON.stringify({
      configuration: {
        inputFields: [
          {
            __typename: 'ContentGenerationBriefTemplateTextField',
            format: 'SINGLE_LINE',
            label: 'Product ID',
            name: 'productId',
          },
        ],
        instructions: 'New instructions',
      },
      id: 'tmpl-1',
      label: 'Updated label',
    })

    await captureOutput(async () => CustomTemplatesUpdate.run(['--file', file]))

    expect(requestInput()).to.deep.equal({
      id: 'tmpl-1',
      inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
      instructions: 'New instructions',
      label: 'Updated label',
    })
  })

  it('errors when a --file body has no updatable properties', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    const file = JSON.stringify({id: 'tmpl-1'})

    const {error} = await captureOutput(async () => CustomTemplatesUpdate.run(['--file', file]))
    expect(error?.message).to.contain('at least one updatable property')
  })

  it('prompts for fields when run with only an id and no update flags', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    inputMock
      .mockResolvedValueOnce('New Label')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('')

    await captureOutput(async () => CustomTemplatesUpdate.run(['--id', 'tmpl-1']))

    expect(requestInput()).to.deep.equal({id: 'tmpl-1', label: 'New Label'})
  })

  it('errors under --force when no update field is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    const {error} = await captureOutput(async () => CustomTemplatesUpdate.run(['--id', 'tmpl-1', '--force']))
    expect(error?.message).to.contain('Provide at least one field to update')
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      CustomTemplatesUpdate.run(['--id', 'tmpl-1', '--label', 'Updated label']),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('returns the updated template as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockUpdatedTemplate(updated)

    const {result} = await captureOutput<CustomTemplate>(async () =>
      CustomTemplatesUpdate.run(['--id', 'tmpl-1', '--label', 'Updated label', '--json']),
    )

    expect(result?.id).to.equal('tmpl-1')
    expect(result?.label).to.equal('Updated label')
  })

  it('errors without calling the API when the entity is not on the profile hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    vi.mocked(fetchCustomTemplate).mockResolvedValueOnce(({cmsHub: {id: 'hub-other'}, id: 'id-1'}) as never)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const {error} = await captureOutput(async () => CustomTemplatesUpdate.run(['--id', 'id-1', '--label', 'New label', '--force']))

    expect(error?.message).to.contain('Custom template "id-1" does not exist on the hub assigned to profile "dev"')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
