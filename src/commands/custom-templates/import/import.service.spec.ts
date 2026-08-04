import {afterEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {
  createImportContext,
  fetchExistingTemplates,
  ImportTemplate,
  importTemplate,
  parseTemplates,
} from './import.service.js'

function exportedTemplate(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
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
      instructions: 'Write copy.',
    },
    defaultModel: {id: 'model-1', label: 'GPT'},
    description: 'A template',
    label: 'My Template',
    ...overrides,
  }
}

function importTemplateFixture(overrides: Partial<ImportTemplate> = {}): ImportTemplate {
  return {
    category: 'General Purpose',
    defaultModelId: 'model-1',
    description: 'A template',
    inputFields: [],
    instructions: 'Write copy.',
    label: 'My Template',
    ...overrides,
  }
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

function mockGraphql(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => body,
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function makeContext(overrides: Partial<Parameters<typeof createImportContext>[0]> = {}) {
  return createImportContext({
    dryRun: false,
    duplicateExistingLabels: new Set<string>(),
    duplicateImportLabels: new Set<string>(),
    existingByLabel: new Map(),
    hubId: 'hub-123',
    token: 'token',
    ...overrides,
  })
}

describe('custom-templates import service', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  describe('parseTemplates', () => {
    it('parses a JSON array of templates', () => {
      const contents = JSON.stringify([exportedTemplate({label: 'One'}), exportedTemplate({label: 'Two'})])

      const result = parseTemplates(contents)

      expect(result).to.have.length(2)
      expect(result[0]).to.deep.equal({
        category: 'General Purpose',
        defaultModelId: 'model-1',
        description: 'A template',
        imageUrl: undefined,
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
        instructions: 'Write copy.',
        label: 'One',
      })
    })

    it('parses newline-delimited JSON', () => {
      const contents = [exportedTemplate({label: 'One'}), exportedTemplate({label: 'Two'})]
        .map((template) => JSON.stringify(template))
        .join('\n')

      const result = parseTemplates(contents)

      expect(result.map((template) => template.label)).to.deep.equal(['One', 'Two'])
    })

    it('throws when a template is missing label, description or category', () => {
      const contents = JSON.stringify([{configuration: {instructions: 'x'}, defaultModel: {label: 'GPT'}, label: 'L'}])

      expect(() => parseTemplates(contents)).to.throw('must contain "label", "description" and "category"')
    })

    it('throws when a template is missing configuration.instructions', () => {
      const contents = JSON.stringify([exportedTemplate({configuration: {inputFields: []}})])

      expect(() => parseTemplates(contents)).to.throw('must contain a "configuration.instructions" string property')
    })

    it('throws when a template is missing defaultModel.id', () => {
      const contents = JSON.stringify([exportedTemplate({defaultModel: {label: 'GPT'}})])

      expect(() => parseTemplates(contents)).to.throw('must contain a "defaultModel.id" string property')
    })

    it('throws when a template has an unsupported input field type', () => {
      const contents = JSON.stringify([
        exportedTemplate({
          configuration: {inputFields: [{__typename: 'Unknown', label: 'X', name: 'x'}], instructions: 'x'},
        }),
      ])

      expect(() => parseTemplates(contents)).to.throw('Unsupported input field type "Unknown"')
    })
  })

  describe('fetchExistingTemplates', () => {
    it('indexes only hub-specific templates by label', async () => {
      mockGraphql({
        data: {
          node: {
            contentGenerationBriefTemplates: [
              hubTemplate({id: 'tmpl-1', label: 'Hub One'}),
              hubTemplate({cmsHub: null, id: 'tmpl-2', label: 'Global'}),
              hubTemplate({cmsHub: {id: 'hub-999', label: 'Other', name: 'other'}, id: 'tmpl-3', label: 'Other Hub'}),
            ],
          },
        },
      })

      const {byLabel, duplicateLabels} = await fetchExistingTemplates('token', 'hub-123')

      expect([...byLabel.keys()]).to.deep.equal(['Hub One'])
      expect([...duplicateLabels]).to.deep.equal([])
    })

    it('collects labels shared by more than one hub-specific template', async () => {
      mockGraphql({
        data: {
          node: {
            contentGenerationBriefTemplates: [
              hubTemplate({id: 'tmpl-1', label: 'My Template'}),
              hubTemplate({id: 'tmpl-2', label: 'My Template'}),
              hubTemplate({id: 'tmpl-3', label: 'Unique'}),
            ],
          },
        },
      })

      const {byLabel, duplicateLabels} = await fetchExistingTemplates('token', 'hub-123')

      expect([...byLabel.keys()]).to.deep.equal(['Unique'])
      expect([...duplicateLabels]).to.deep.equal(['My Template'])
    })
  })

  describe('importTemplate', () => {
    it('creates a new template when none exists with the label', async () => {
      mockGraphql({
        data: {createContentGenerationBriefTemplate: {...hubTemplate({id: 'tmpl-new', label: 'My Template'})}},
      })

      const result = await importTemplate(makeContext(), importTemplateFixture())

      expect(result).to.deep.equal({action: 'created', id: 'tmpl-new', label: 'My Template'})
    })

    it('sends the resolved model id when creating', async () => {
      mockGraphql({
        data: {createContentGenerationBriefTemplate: {...hubTemplate({id: 'tmpl-new', label: 'My Template'})}},
      })

      await importTemplate(makeContext(), importTemplateFixture())

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
      expect(variables.input).to.include({cmsHubId: 'hub-123', defaultModelId: 'model-1'})
    })

    it('updates an existing template in place', async () => {
      const existing = new Map([['My Template', hubTemplate({id: 'tmpl-1', label: 'My Template'})]])
      mockGraphql({
        data: {updateContentGenerationBriefTemplate: {...hubTemplate({id: 'tmpl-1', label: 'My Template'})}},
      })

      const result = await importTemplate(makeContext({existingByLabel: existing}), importTemplateFixture())

      expect(result).to.deep.equal({action: 'updated', id: 'tmpl-1', label: 'My Template'})

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
      expect(variables.input).to.include({defaultModelId: 'model-1', id: 'tmpl-1'})
    })

    it('does not call the API on a dry-run create', async () => {
      mockGraphql({})

      const result = await importTemplate(makeContext({dryRun: true}), importTemplateFixture())

      expect(result).to.deep.equal({action: 'created', label: 'My Template'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('does not call the API on a dry-run update', async () => {
      const existing = new Map([['My Template', hubTemplate({id: 'tmpl-1', label: 'My Template'})]])
      mockGraphql({})

      const result = await importTemplate(
        makeContext({dryRun: true, existingByLabel: existing}),
        importTemplateFixture(),
      )

      expect(result).to.deep.equal({action: 'updated', id: 'tmpl-1', label: 'My Template'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('records a failure when the create mutation errors', async () => {
      mockGraphql({errors: [{message: 'Boom'}]})

      const result = await importTemplate(makeContext(), importTemplateFixture())

      expect(result.action).to.equal('failed')
      expect(result.error).to.contain('Boom')
    })

    it('skips a template whose label is duplicated in the import file', async () => {
      mockGraphql({})

      const result = await importTemplate(
        makeContext({duplicateImportLabels: new Set(['My Template'])}),
        importTemplateFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'My Template', reason: 'duplicate-import'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('skips a template whose label is duplicated in the existing data', async () => {
      mockGraphql({})

      const result = await importTemplate(
        makeContext({duplicateExistingLabels: new Set(['My Template'])}),
        importTemplateFixture(),
      )

      expect(result).to.deep.equal({action: 'skipped', label: 'My Template', reason: 'duplicate-existing'})
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })
  })
})
