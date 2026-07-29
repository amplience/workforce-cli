import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {confirm, input} from '../../../lib/prompts.js'
import CustomTemplatesCreate from './create.command.js'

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

const created: CustomTemplate = {
  category: 'General Purpose',
  cmsHub: {id: 'hub-123', label: 'Hub label', name: 'hub-name'},
  configuration: {
    inputFields: [
      {
        __typename: 'ContentGenerationBriefTemplateTextField',
        format: 'SINGLE_LINE',
        label: 'Product ID',
        name: 'productId',
      },
    ],
    instructions: 'Do the thing',
  },
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'From file',
  id: 'tmpl-new',
  imageUrl: 'https://example.com/img.png',
  inputSchema: {},
  label: 'File Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

function mockCreatedTemplate(template: CustomTemplate): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        createContentGenerationBriefTemplate: template,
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

describe('custom-templates create', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    // Inline flag values are not file paths, so by default nothing resolves to a file.
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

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
    process.env.COLUMNS = originalColumns
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      CustomTemplatesCreate.run([
        '--label',
        'New',
        '--description',
        'Desc',
        '--category',
        'General Purpose',
        '--instructions',
        'Do it',
        '--default-model-id',
        'model-1',
      ]),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a template from flags and sends the flag values as the input', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)

    await captureOutput(async () =>
      CustomTemplatesCreate.run([
        '--label',
        'File Template',
        '--description',
        'From file',
        '--category',
        'General Purpose',
        '--instructions',
        'Do the thing',
        '--default-model-id',
        'model-1',
      ]),
    )

    expect(inputMock).not.toHaveBeenCalled()
    expect(requestInput()).to.deep.equal({
      category: 'General Purpose',
      cmsHubId: 'hub-123',
      defaultModelId: 'model-1',
      description: 'From file',
      inputFields: [],
      instructions: 'Do the thing',
      label: 'File Template',
    })
  })

  it('creates a template from a --file body, converting input fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)

    const file = JSON.stringify({
      category: 'General Purpose',
      configuration: {
        inputFields: [
          {
            __typename: 'ContentGenerationBriefTemplateTextField',
            format: 'SINGLE_LINE',
            label: 'Product ID',
            name: 'productId',
          },
        ],
        instructions: 'Do the thing',
      },
      defaultModel: {id: 'model-1', label: 'GPT'},
      description: 'From file',
      imageUrl: 'https://example.com/img.png',
      label: 'File Template',
    })

    await captureOutput(async () => CustomTemplatesCreate.run(['--file', file]))

    expect(requestInput()).to.deep.equal({
      category: 'General Purpose',
      cmsHubId: 'hub-123',
      defaultModelId: 'model-1',
      description: 'From file',
      imageUrl: 'https://example.com/img.png',
      inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
      instructions: 'Do the thing',
      label: 'File Template',
    })
  })

  it('errors when a --file body is missing required properties', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)

    const file = JSON.stringify({description: 'no label', label: 'Has label'})

    const {error} = await captureOutput(async () => CustomTemplatesCreate.run(['--file', file]))
    expect(error?.message).to.contain('must contain "label", "description" and "category"')
  })

  it('prompts for required values when flags are omitted', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)

    inputMock
      .mockResolvedValueOnce('Prompted Label')
      .mockResolvedValueOnce('Prompted Description')
      .mockResolvedValueOnce('Prompted Category')
      .mockResolvedValueOnce('Prompted Instructions')
      .mockResolvedValueOnce('model-1')

    await captureOutput(async () => CustomTemplatesCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(5)
    expect(requestInput()).to.deep.equal({
      category: 'Prompted Category',
      cmsHubId: 'hub-123',
      defaultModelId: 'model-1',
      description: 'Prompted Description',
      inputFields: [],
      instructions: 'Prompted Instructions',
      label: 'Prompted Label',
    })
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      CustomTemplatesCreate.run([
        '--label',
        'File Template',
        '--description',
        'From file',
        '--category',
        'General Purpose',
        '--instructions',
        'Do the thing',
        '--default-model-id',
        'model-1',
      ]),
    )

    expect(error?.message).to.contain('Aborted')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('returns the created template as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedTemplate(created)

    const {result} = await captureOutput<CustomTemplate>(async () =>
      CustomTemplatesCreate.run([
        '--label',
        'File Template',
        '--description',
        'From file',
        '--category',
        'General Purpose',
        '--instructions',
        'Do the thing',
        '--default-model-id',
        'model-1',
        '--json',
      ]),
    )

    expect(result?.id).to.equal('tmpl-new')
  })
})
