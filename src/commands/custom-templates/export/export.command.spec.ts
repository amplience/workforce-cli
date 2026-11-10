import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import CustomTemplatesExport from './export.command.js'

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
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({data: {node: {contentGenerationBriefTemplates: templates}}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function template(overrides: Partial<CustomTemplate> & {id: string}): CustomTemplate {
  return {
    category: 'General Purpose',
    cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
    configuration: {inputFields: [], instructions: null},
    createdDate: '2026-01-01T00:00:00.000Z',
    defaultModel: {id: 'model-1', label: 'GPT'},
    description: 'A template',
    imageUrl: null,
    inputSchema: {},
    label: overrides.id,
    outputSchema: {},
    roles: [],
    status: 'PUBLISHED',
    ...overrides,
  }
}

describe('custom-templates export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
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
    const {error} = await captureOutput(async () => CustomTemplatesExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports templates as NDJSON by default, one per line', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = template({id: 'first'})
    const second = template({id: 'second'})
    mockTemplates([first, second])

    const {stdout} = await captureOutput(async () => CustomTemplatesExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect(JSON.parse(lines[0])).to.deep.equal(first)
    expect(JSON.parse(lines[1])).to.deep.equal(second)
  })

  it('includes global templates in the export', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const hubTemplate = template({id: 'hub-tmpl'})
    const globalTemplate = template({cmsHub: null, id: 'global-tmpl'})
    mockTemplates([hubTemplate, globalTemplate])

    const {stdout} = await captureOutput(async () => CustomTemplatesExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect(JSON.parse(lines[0]).id).to.equal('hub-tmpl')
    expect(JSON.parse(lines[1]).id).to.equal('global-tmpl')
  })

  it('exports a JSON array when --format json is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = template({id: 'first'})
    mockTemplates([first])

    const {stdout} = await captureOutput(async () => CustomTemplatesExport.run(['--format', 'json']))

    const parsed = JSON.parse(stdout) as CustomTemplate[]
    expect(parsed).to.deep.equal([first])
  })

  it('returns the exported templates as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTemplates([template({id: 'hub-tmpl'})])

    const {result} = await captureOutput<CustomTemplate[]>(async () => CustomTemplatesExport.run(['--json']))

    expect(result).to.have.length(1)
    expect(result?.[0].id).to.equal('hub-tmpl')
  })
})
