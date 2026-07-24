import {afterEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate, CustomTemplateInputField} from '../../types/custom-templates.js'

import {
  createCustomTemplate,
  fetchCustomTemplates,
  isHubSpecificTemplate,
  parseCustomTemplateFile,
  toInputFieldsInput,
  updateCustomTemplate,
} from './custom-templates.service.js'

function field(
  overrides: Partial<CustomTemplateInputField> & {__typename: string; name: string},
): CustomTemplateInputField {
  return {label: overrides.name, ...overrides}
}

function lastRequestInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

describe('custom-templates service', () => {
  describe('toInputFieldsInput', () => {
    it('converts text fields, preserving each format', () => {
      const fields: CustomTemplateInputField[] = [
        field({
          __typename: 'ContentGenerationBriefTemplateTextField',
          format: 'SINGLE_LINE',
          label: 'Single',
          name: 'single',
        }),
        field({
          __typename: 'ContentGenerationBriefTemplateTextField',
          format: 'MULTI_LINE',
          label: 'Multi',
          name: 'multi',
        }),
        field({__typename: 'ContentGenerationBriefTemplateTextField', format: 'MARKDOWN', label: 'Rich', name: 'rich'}),
      ]

      expect(toInputFieldsInput(fields)).to.deep.equal([
        {text: {format: 'SINGLE_LINE', label: 'Single', name: 'single'}},
        {text: {format: 'MULTI_LINE', label: 'Multi', name: 'multi'}},
        {text: {format: 'MARKDOWN', label: 'Rich', name: 'rich'}},
      ])
    })

    it('converts image fields without a format', () => {
      const fields: CustomTemplateInputField[] = [
        field({__typename: 'ContentGenerationBriefTemplateImageField', label: 'Image', name: 'image'}),
      ]

      expect(toInputFieldsInput(fields)).to.deep.equal([{image: {label: 'Image', name: 'image'}}])
    })

    it('converts keyValue fields without a format', () => {
      const fields: CustomTemplateInputField[] = [
        field({__typename: 'ContentGenerationBriefTemplateKeyValueField', label: 'Table', name: 'table'}),
      ]

      expect(toInputFieldsInput(fields)).to.deep.equal([{keyValue: {label: 'Table', name: 'table'}}])
    })

    it('converts a mix of field types in order', () => {
      const fields: CustomTemplateInputField[] = [
        field({
          __typename: 'ContentGenerationBriefTemplateTextField',
          format: 'SINGLE_LINE',
          label: 'Product ID',
          name: 'productId',
        }),
        field({__typename: 'ContentGenerationBriefTemplateImageField', label: 'Product Image', name: 'productImage'}),
        field({
          __typename: 'ContentGenerationBriefTemplateKeyValueField',
          label: 'Product Table',
          name: 'productTable',
        }),
      ]

      expect(toInputFieldsInput(fields)).to.deep.equal([
        {text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}},
        {image: {label: 'Product Image', name: 'productImage'}},
        {keyValue: {label: 'Product Table', name: 'productTable'}},
      ])
    })

    it('throws for a __typename that does not follow the convention', () => {
      const fields: CustomTemplateInputField[] = [field({__typename: 'SomethingElse', label: 'X', name: 'x'})]

      expect(() => toInputFieldsInput(fields)).to.throw('Unsupported input field type "SomethingElse" for field "x"')
    })
  })

  describe('parseCustomTemplateFile', () => {
    it('extracts all scalar fields from a get/export shape', () => {
      const parsed = {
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
        id: 'tmpl-1',
        imageUrl: 'https://example.com/img.png',
        label: 'My Template',
      }

      expect(parseCustomTemplateFile(parsed)).to.deep.equal({
        category: 'General Purpose',
        defaultModelId: 'model-1',
        description: 'A template',
        id: 'tmpl-1',
        imageUrl: 'https://example.com/img.png',
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
        instructions: 'Write copy.',
        label: 'My Template',
      })
    })

    it('returns undefined for absent optional fields', () => {
      const result = parseCustomTemplateFile({category: 'C', description: 'D', id: 'tmpl-1', label: 'L'})

      expect(result.instructions).to.equal(undefined)
      expect(result.inputFields).to.equal(undefined)
      expect(result.defaultModelId).to.equal(undefined)
      expect(result.imageUrl).to.equal(undefined)
    })

    it('returns undefined inputFields when configuration has no inputFields', () => {
      const result = parseCustomTemplateFile({configuration: {instructions: 'Do it'}})

      expect(result.instructions).to.equal('Do it')
      expect(result.inputFields).to.equal(undefined)
    })

    it('throws when configuration.inputFields contains an unsupported field type', () => {
      const parsed = {
        configuration: {inputFields: [{__typename: 'Unknown', label: 'X', name: 'x'}]},
      }

      expect(() => parseCustomTemplateFile(parsed)).to.throw('Unsupported input field type "Unknown"')
    })

    it('converts image fields inside configuration.inputFields', () => {
      const result = parseCustomTemplateFile({
        configuration: {
          inputFields: [
            {__typename: 'ContentGenerationBriefTemplateImageField', label: 'Product Image', name: 'productImage'},
          ],
          instructions: 'Do it',
        },
      })

      expect(result.inputFields).to.deep.equal([{image: {label: 'Product Image', name: 'productImage'}}])
    })

    it('converts keyValue fields inside configuration.inputFields', () => {
      const result = parseCustomTemplateFile({
        configuration: {
          inputFields: [
            {__typename: 'ContentGenerationBriefTemplateKeyValueField', label: 'Product Table', name: 'productTable'},
          ],
          instructions: 'Do it',
        },
      })

      expect(result.inputFields).to.deep.equal([{keyValue: {label: 'Product Table', name: 'productTable'}}])
    })

    it('converts a real-world mix of all field types inside configuration.inputFields', () => {
      const result = parseCustomTemplateFile({
        configuration: {
          inputFields: [
            {
              __typename: 'ContentGenerationBriefTemplateTextField',
              format: 'SINGLE_LINE',
              label: 'Product ID',
              name: 'productId',
            },
            {
              __typename: 'ContentGenerationBriefTemplateTextField',
              format: 'MULTI_LINE',
              label: 'Product Multi Line',
              name: 'productMultiLine',
            },
            {
              __typename: 'ContentGenerationBriefTemplateTextField',
              format: 'MARKDOWN',
              label: 'Product Rich Text',
              name: 'productRichText',
            },
            {__typename: 'ContentGenerationBriefTemplateImageField', label: 'Product Image', name: 'productImage'},
            {__typename: 'ContentGenerationBriefTemplateKeyValueField', label: 'Product Table', name: 'productTable'},
          ],
          instructions: 'Write copy.',
        },
      })

      expect(result.inputFields).to.deep.equal([
        {text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}},
        {text: {format: 'MULTI_LINE', label: 'Product Multi Line', name: 'productMultiLine'}},
        {text: {format: 'MARKDOWN', label: 'Product Rich Text', name: 'productRichText'}},
        {image: {label: 'Product Image', name: 'productImage'}},
        {keyValue: {label: 'Product Table', name: 'productTable'}},
      ])
    })

    it('returns empty inputFields array when configuration.inputFields is empty', () => {
      const result = parseCustomTemplateFile({configuration: {inputFields: [], instructions: 'Do it'}})

      expect(result.inputFields).to.deep.equal([])
    })

    it('returns undefined defaultModelId when defaultModel is null', () => {
      const result = parseCustomTemplateFile({defaultModel: null, id: 'tmpl-1', label: 'L'})

      expect(result.defaultModelId).to.equal(undefined)
    })

    it('ignores non-string scalar fields', () => {
      const result = parseCustomTemplateFile({category: 42, description: true, id: 'tmpl-1', label: null})

      expect(result.category).to.equal(undefined)
      expect(result.description).to.equal(undefined)
      expect(result.label).to.equal(undefined)
      expect(result.id).to.equal('tmpl-1')
    })
  })

  describe('isHubSpecificTemplate', () => {
    const hub = {id: 'hub-123', label: 'Hub', name: 'hub'}
    const baseTemplate = {
      category: null,
      configuration: {inputFields: [], instructions: null},
      createdDate: '2026-01-01T00:00:00.000Z',
      defaultModel: null,
      description: null,
      id: 'tmpl-1',
      imageUrl: null,
      inputSchema: {},
      label: 'T',
      outputSchema: {},
      roles: [],
      status: 'PUBLISHED',
    }

    it('returns true when cmsHub.id matches the given hub id', () => {
      expect(isHubSpecificTemplate({...baseTemplate, cmsHub: hub}, 'hub-123')).to.equal(true)
    })

    it('returns false when cmsHub is null (globally installed template)', () => {
      expect(isHubSpecificTemplate({...baseTemplate, cmsHub: null}, 'hub-123')).to.equal(false)
    })

    it('returns false when cmsHub.id does not match the given hub id', () => {
      expect(isHubSpecificTemplate({...baseTemplate, cmsHub: {...hub, id: 'hub-999'}}, 'hub-123')).to.equal(false)
    })
  })

  describe('fetchCustomTemplates', () => {
    afterEach(() => {
      vi.clearAllMocks()
      vi.unstubAllGlobals()
    })

    function mockListResponse(templates: CustomTemplate[]): void {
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

    const sampleTemplate: CustomTemplate = {
      category: 'General Purpose',
      cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
      configuration: {inputFields: [], instructions: null},
      createdDate: '2026-01-01T00:00:00.000Z',
      defaultModel: {id: 'model-1', label: 'GPT'},
      description: 'A template',
      id: 'tmpl-1',
      imageUrl: null,
      inputSchema: {},
      label: 'My Template',
      outputSchema: {},
      roles: [],
      status: 'PUBLISHED',
    }

    it('returns templates returned by the API', async () => {
      mockListResponse([sampleTemplate])

      const result = await fetchCustomTemplates('token', 'hub-123')
      expect(result).to.deep.equal([sampleTemplate])
    })

    it('returns an empty array when the hub has no templates', async () => {
      mockListResponse([])

      const result = await fetchCustomTemplates('token', 'hub-123')
      expect(result).to.deep.equal([])
    })

    it('returns an empty array when contentGenerationBriefTemplates is absent', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({data: {node: {}}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )

      const result = await fetchCustomTemplates('token', 'hub-123')
      expect(result).to.deep.equal([])
    })

    it('passes the hubId as a variable', async () => {
      mockListResponse([])

      await fetchCustomTemplates('token', 'hub-123')

      const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
      const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
      const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
      expect(variables).to.deep.equal({hubId: 'hub-123'})
    })
  })

  describe('createCustomTemplate', () => {
    afterEach(() => {
      vi.clearAllMocks()
      vi.unstubAllGlobals()
    })

    function mockCreateResponse(template: CustomTemplate): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({data: {createContentGenerationBriefTemplate: template}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )
    }

    const created: CustomTemplate = {
      category: 'General Purpose',
      cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
      configuration: {inputFields: [], instructions: 'Write copy.'},
      createdDate: '2026-01-01T00:00:00.000Z',
      defaultModel: {id: 'model-1', label: 'GPT'},
      description: 'A template',
      id: 'tmpl-new',
      imageUrl: null,
      inputSchema: {},
      label: 'My Template',
      outputSchema: {},
      roles: [],
      status: 'PUBLISHED',
    }

    it('returns the created template', async () => {
      mockCreateResponse(created)

      const result = await createCustomTemplate('token', {
        category: 'General Purpose',
        cmsHubId: 'hub-123',
        defaultModelId: 'model-1',
        description: 'A template',
        inputFields: [],
        instructions: 'Write copy.',
        label: 'My Template',
      })

      expect(result).to.deep.equal(created)
    })

    it('sends all required fields in the input variable', async () => {
      mockCreateResponse(created)

      await createCustomTemplate('token', {
        category: 'General Purpose',
        cmsHubId: 'hub-123',
        defaultModelId: 'model-1',
        description: 'A template',
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
        instructions: 'Write copy.',
        label: 'My Template',
      })

      expect(lastRequestInput()).to.deep.equal({
        category: 'General Purpose',
        cmsHubId: 'hub-123',
        defaultModelId: 'model-1',
        description: 'A template',
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
        instructions: 'Write copy.',
        label: 'My Template',
      })
    })

    it('includes imageUrl in the input when provided', async () => {
      mockCreateResponse(created)

      await createCustomTemplate('token', {
        category: 'General Purpose',
        cmsHubId: 'hub-123',
        defaultModelId: 'model-1',
        description: 'A template',
        imageUrl: 'https://example.com/img.png',
        inputFields: [],
        instructions: 'Write copy.',
        label: 'My Template',
      })

      expect(lastRequestInput()).to.include({imageUrl: 'https://example.com/img.png'})
    })

    it('omits imageUrl from the input when not provided', async () => {
      mockCreateResponse(created)

      await createCustomTemplate('token', {
        category: 'General Purpose',
        cmsHubId: 'hub-123',
        defaultModelId: 'model-1',
        description: 'A template',
        inputFields: [],
        instructions: 'Write copy.',
        label: 'My Template',
      })

      expect(lastRequestInput()).not.to.have.property('imageUrl')
    })
  })

  describe('updateCustomTemplate', () => {
    afterEach(() => {
      vi.clearAllMocks()
      vi.unstubAllGlobals()
    })

    function mockUpdateResponse(template: CustomTemplate): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          json: async () => ({data: {updateContentGenerationBriefTemplate: template}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        })),
      )
    }

    const updated: CustomTemplate = {
      category: 'General Purpose',
      cmsHub: {id: 'hub-123', label: 'Hub', name: 'hub'},
      configuration: {inputFields: [], instructions: 'Updated.'},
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

    it('returns the updated template', async () => {
      mockUpdateResponse(updated)

      const result = await updateCustomTemplate('token', {id: 'tmpl-1', label: 'Updated label'})

      expect(result).to.deep.equal(updated)
    })

    it('sends only the id and the provided fields in the input variable', async () => {
      mockUpdateResponse(updated)

      await updateCustomTemplate('token', {id: 'tmpl-1', label: 'Updated label'})

      expect(lastRequestInput()).to.deep.equal({id: 'tmpl-1', label: 'Updated label'})
    })

    it('omits undefined optional fields from the input', async () => {
      mockUpdateResponse(updated)

      await updateCustomTemplate('token', {category: 'General Purpose', id: 'tmpl-1'})

      const sent = lastRequestInput()
      expect(sent).to.deep.equal({category: 'General Purpose', id: 'tmpl-1'})
      expect(sent).not.to.have.property('label')
      expect(sent).not.to.have.property('description')
      expect(sent).not.to.have.property('imageUrl')
    })

    it('includes inputFields when provided', async () => {
      mockUpdateResponse(updated)

      await updateCustomTemplate('token', {
        id: 'tmpl-1',
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
      })

      expect(lastRequestInput()).to.deep.equal({
        id: 'tmpl-1',
        inputFields: [{text: {format: 'SINGLE_LINE', label: 'Product ID', name: 'productId'}}],
      })
    })
  })
})
