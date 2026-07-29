import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {input} from '../../../lib/prompts.js'
import CustomTemplatesGet from './get.command.js'

vi.mock('../../../lib/prompts.js', () => ({
  input: vi.fn(),
}))

const inputMock = vi.mocked(input)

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

function mockTemplate(template: CustomTemplate | null): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: template,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleTemplate: CustomTemplate = {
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
    instructions: 'Write concise copy.',
  },
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'An example template',
  id: 'tmpl-1',
  imageUrl: 'https://example.com/image.png',
  inputSchema: {},
  label: 'My Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

describe('custom-templates get', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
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
    const {error} = await captureOutput(async () => CustomTemplatesGet.run(['--id', 'tmpl-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets a custom template and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplate(sampleTemplate)

    const {stdout} = await captureOutput(async () => CustomTemplatesGet.run(['--id', 'tmpl-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬───────────────────────────────┐
        │ Custom template │                               │
        ├─────────────────┼───────────────────────────────┤
        │ ID              │ tmpl-1                        │
        ├─────────────────┼───────────────────────────────┤
        │ Label           │ My Template                   │
        ├─────────────────┼───────────────────────────────┤
        │ Description     │ An example template           │
        ├─────────────────┼───────────────────────────────┤
        │ Category        │ General Purpose               │
        ├─────────────────┼───────────────────────────────┤
        │ Status          │ PUBLISHED                     │
        ├─────────────────┼───────────────────────────────┤
        │ Scope           │ Hub                           │
        ├─────────────────┼───────────────────────────────┤
        │ Hub             │ hub-123                       │
        ├─────────────────┼───────────────────────────────┤
        │ Default model   │ GPT                           │
        ├─────────────────┼───────────────────────────────┤
        │ Image URL       │ https://example.com/image.png │
        ├─────────────────┼───────────────────────────────┤
        │ Input fields    │ productId                     │
        ├─────────────────┼───────────────────────────────┤
        │ Instructions    │ Write concise copy.           │
        ├─────────────────┼───────────────────────────────┤
        │ Created         │ 2026-01-01T00:00:00.000Z      │
        └─────────────────┴───────────────────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'tmpl-1'})
  })

  it('errors when no template matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplate(null)

    const {error} = await captureOutput(async () => CustomTemplatesGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No custom template found with id "missing"')
    expect(error?.message).to.contain('Run "workforce custom-templates list"')
  })

  it('returns the template as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplate(sampleTemplate)

    const {result} = await captureOutput<CustomTemplate>(async () =>
      CustomTemplatesGet.run(['--id', 'tmpl-1', '--json']),
    )

    expect(result?.id).to.equal('tmpl-1')
    expect(result?.label).to.equal('My Template')
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplate(sampleTemplate)
    inputMock.mockResolvedValueOnce('tmpl-1')

    await captureOutput(async () => CustomTemplatesGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Id'})
  })
})
