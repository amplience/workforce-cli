import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import CustomTemplatesList from './list.command.js'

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

function mockTemplates(templates: CustomTemplate[]): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentGenerationBriefTemplates: templates,
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const hubTemplate: CustomTemplate = {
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
  description: 'A hub-specific template',
  id: 'tmpl-1',
  imageUrl: 'https://example.com/image.png',
  inputSchema: {},
  label: 'My Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

const globalTemplate: CustomTemplate = {
  ...hubTemplate,
  cmsHub: null,
  description: 'A global template',
  id: 'tmpl-2',
  label: 'Global Template',
}

describe('custom-templates list', () => {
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
    const {error} = await captureOutput(async () => CustomTemplatesList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => CustomTemplatesList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists custom templates in a table, marking hub and global scope', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplates([hubTemplate, globalTemplate])

    const {stdout} = await captureOutput(async () => CustomTemplatesList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬──────────────────┬────────┬──────────────────┬──────────────────────────┐
        │             ID             │         Label          │     Category     │ Scope  │      Model       │         Created          │
        ├────────────────────────────┼────────────────────────┼──────────────────┼────────┼──────────────────┼──────────────────────────┤
        │ tmpl-1                     │ My Template            │ General Purpose  │ Hub    │ GPT              │ 2026-01-01T00:00:00.000Z │
        ├────────────────────────────┼────────────────────────┼──────────────────┼────────┼──────────────────┼──────────────────────────┤
        │ tmpl-2                     │ Global Template        │ General Purpose  │ Global │ GPT              │ 2026-01-01T00:00:00.000Z │
        └────────────────────────────┴────────────────────────┴──────────────────┴────────┴──────────────────┴──────────────────────────┘
      "
    `)
  })

  it('reports when there are no templates', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplates([])

    const {stdout} = await captureOutput(async () => CustomTemplatesList.run([]))
    expect(stdout).toEqual(`No custom templates found.\n`)
  })

  it('passes the hub id to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplates([hubTemplate])

    await captureOutput(async () => CustomTemplatesList.run([]))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({hubId: 'hub-123'})
  })

  it('returns the templates as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplates([hubTemplate])

    const {result} = await captureOutput<CustomTemplate[]>(async () => CustomTemplatesList.run(['--json']))

    expect(result).to.have.length(1)
    expect(result?.[0].id).to.equal('tmpl-1')
  })
})
