import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'
import type {DependencyImportSummary} from '../../../types/import.js'

import {createAiModelImporter} from '../../../lib/import/importers/ai-model.js'
import {noopTransport} from '../../../lib/import/importers/importer-test-utils.js'
import {confirm} from '../../../lib/prompts.js'
import {buildDependencyStages} from '../../shared/import-transports.service.js'
import CustomTemplatesImport from './import.command.js'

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

vi.mock('../../shared/import-transports.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/import-transports.service.js')>()
  return {...actual, buildDependencyStages: vi.fn(async () => [])}
})

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)
const buildDependencyStagesMock = vi.mocked(buildDependencyStages)

async function runImport(argv: string[]): Promise<DependencyImportSummary> {
  const result = await CustomTemplatesImport.run([
    ...argv,
    '--dependencies-dir',
    '/tmp/workforce-cli-custom-templates-dependencies',
    '--log-file',
    '/tmp/workforce-cli-custom-templates-import.log',
  ])
  return result
}

function hubTemplate(overrides: Partial<CustomTemplate> & {id: string; label: string}): CustomTemplate {
  return {
    category: 'General Purpose',
    cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
    configuration: {inputFields: [], instructions: null},
    createdDate: '2026-01-01T00:00:00.000Z',
    defaultModel: {id: 'model-1', label: 'GPT'},
    description: 'A template',
    imageUrl: null,
    inputSchema: {},
    outputSchema: {},
    roles: [],
    status: 'PUBLISHED',
    ...overrides,
  }
}

function exportedTemplate(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    category: 'General Purpose',
    configuration: {inputFields: [], instructions: 'Write copy.'},
    defaultModel: {id: 'model-1', label: 'GPT'},
    description: 'A template',
    label: 'My Template',
    ...overrides,
  }
}

type Routes = {
  created?: CustomTemplate
  existing?: CustomTemplate[]
  updated?: CustomTemplate
}

function mockRoutedFetch(routes: Routes): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('contentGenerationBriefTemplates')) {
        data = {node: {contentGenerationBriefTemplates: routes.existing ?? []}}
      } else if (query.includes('createContentGenerationBriefTemplate')) {
        data = {
          createContentGenerationBriefTemplate: routes.created ?? hubTemplate({id: 'tmpl-new', label: 'My Template'}),
        }
      } else if (query.includes('updateContentGenerationBriefTemplate')) {
        data = {
          updateContentGenerationBriefTemplate: routes.updated ?? hubTemplate({id: 'tmpl-1', label: 'My Template'}),
        }
      } else if (query.includes('organizations')) {
        data = {viewer: {organizations: {edges: []}}}
      } else {
        data = {}
      }

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

function fetchCallsMatching(substring: string): unknown[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.filter(([, init]) => (init as {body: string}).body.includes(substring))
}

describe('custom-templates import', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    confirmMock.mockResolvedValue(true)
    buildDependencyStagesMock.mockResolvedValue([])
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

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () =>
      runImport(['--file', JSON.stringify([exportedTemplate()]), '--force']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when the file contains no templates', async () => {
    withProfile()
    mockRoutedFetch({})

    const {error} = await captureOutput(async () => runImport(['--file', '[]', '--force']))
    expect(error?.message).to.contain('No custom templates found')
  })

  it('creates a new template and returns a summary', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      runImport(['--file', JSON.stringify([exportedTemplate()]), '--force']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(1)
  })

  it('updates an existing template in place', async () => {
    withProfile()
    mockRoutedFetch({existing: [hubTemplate({id: 'tmpl-1', label: 'My Template'})]})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      runImport(['--file', JSON.stringify([exportedTemplate()]), '--force']),
    )

    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.created).to.equal(0)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBriefTemplate')).to.have.length(1)
  })

  it('does not mutate anything on a dry run', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      runImport(['--file', JSON.stringify([exportedTemplate()]), '--dry-run', '--force']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
  })

  it('aborts when the user declines the confirmation', async () => {
    withProfile()
    mockRoutedFetch({existing: []})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () => runImport(['--file', JSON.stringify([exportedTemplate()])]))

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
  })

  it('skips all templates sharing a label duplicated in the import file', async () => {
    withProfile()
    mockRoutedFetch({existing: []})

    const file = JSON.stringify([
      exportedTemplate({id: 'tmpl-a', label: 'My Template'}),
      exportedTemplate({id: 'tmpl-b', label: 'My Template'}),
    ])

    const {result} = await captureOutput<DependencyImportSummary>(async () => runImport(['--file', file, '--force']))

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBriefTemplate')).to.have.length(0)
  })

  it('skips a template whose label is duplicated in the existing hub data', async () => {
    withProfile()
    mockRoutedFetch({
      existing: [hubTemplate({id: 'tmpl-1', label: 'My Template'}), hubTemplate({id: 'tmpl-2', label: 'My Template'})],
    })

    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      runImport(['--file', JSON.stringify([exportedTemplate({label: 'My Template'})]), '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
    expect(fetchCallsMatching('updateContentGenerationBriefTemplate')).to.have.length(0)
  })

  it.each([[[]], [['--with-dependencies']]])(
    'skips a template whose default model is deprecated (flags: %j)',
    async (flags) => {
      withProfile()
      mockRoutedFetch({existing: []})
      const modelId = Buffer.from('ContentGenerationModel:gpt').toString('base64')
      const retiredModel = {enabled: true, id: modelId, lifecycle: {retirementDate: null, stage: 'RETIRED'}}
      buildDependencyStagesMock.mockResolvedValue([
        {
          def: createAiModelImporter(
            {...noopTransport(), list: async () => [retiredModel as never]},
            'hub-123',
            () => [],
          ) as never,
          items: [{enabled: true, id: modelId, lifecycle: {stage: 'RETIRED'}}],
        },
      ])

      const {error, result, stdout} = await captureOutput<DependencyImportSummary>(async () =>
        runImport([
          '--file',
          JSON.stringify([exportedTemplate({defaultModel: {id: modelId, label: 'GPT'}})]),
          '--force',
          ...flags,
        ]),
      )

      expect(error?.message).to.equal(undefined)
      expect(result?.counts.skipped).to.equal(1)
      expect(result?.counts.created).to.equal(0)
      expect(stdout).to.contain('model has been deprecated')
      expect(fetchCallsMatching('createContentGenerationBriefTemplate')).to.have.length(0)
    },
  )
})
