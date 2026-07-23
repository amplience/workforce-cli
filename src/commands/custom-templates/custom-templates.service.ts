import type {
  CustomTemplate,
  CustomTemplateInputField,
  CustomTemplateInputFieldInput,
} from '../../types/custom-templates.js'

import {graphqlRequest} from '../../lib/graphql.js'

const TEXT_FIELD_TYPENAME = 'ContentGenerationBriefTemplateTextField'

/**
 * GraphQL selection set for every top-level property of the
 * `ContentGenerationBriefTemplate` type. Shared by the get, list, create and
 * update operations so their output shape is consistent. The object-typed
 * `cmsHub` and `defaultModel` references are represented by their identifying
 * fields.
 */
export const CUSTOM_TEMPLATE_FIELDS = `createdDate
      id
      label
      description
      category
      inputSchema
      outputSchema
      roles
      status
      imageUrl
      cmsHub { id name label }
      defaultModel { id label }
      configuration {
        inputFields {
          label
          name
          __typename
          ... on ${TEXT_FIELD_TYPENAME} {
            format
          }
        }
        instructions
      }`

/**
 * Convert the `configuration.inputFields` returned by the API into the wrapped
 * shape the create/update mutations expect (e.g. `{text: {label, name,
 * format}}`). Only text fields are supported; any other field type throws so the
 * caller can surface a clear error rather than silently dropping a field.
 */
export function toInputFieldsInput(fields: CustomTemplateInputField[]): CustomTemplateInputFieldInput[] {
  return fields.map((field) => {
    if (field.__typename === TEXT_FIELD_TYPENAME) {
      return {text: {format: field.format ?? 'SINGLE_LINE', label: field.label, name: field.name}}
    }

    throw new Error(`Unsupported input field type "${field.__typename}" for field "${field.name}"`)
  })
}

/**
 * Whether the template is specific to the given hub, as opposed to a globally
 * installed template available to every hub. A globally installed template has a
 * `null` cmsHub; a hub-specific template's cmsHub id matches the current hub.
 */
export function isHubSpecificTemplate(template: CustomTemplate, hubId: string): boolean {
  return template.cmsHub !== null && template.cmsHub.id === hubId
}

const LIST_CUSTOM_TEMPLATES_QUERY = `query ListContentGenerationBriefTemplates($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationBriefTemplates {
        ${CUSTOM_TEMPLATE_FIELDS}
      }
    }
  }
}`

type ListCustomTemplatesResponse = {
  node?: {
    contentGenerationBriefTemplates?: CustomTemplate[]
  }
}

/**
 * Fetch every custom template visible on the given hub from the Amplience
 * GraphQL API. The `contentGenerationBriefTemplates` field is a plain list (no
 * pagination, capped at 150 per hub), so all templates are returned in a single
 * request. The result includes both hub-specific and globally installed
 * templates.
 */
export async function fetchCustomTemplates(token: string, hubId: string): Promise<CustomTemplate[]> {
  const data = await graphqlRequest<ListCustomTemplatesResponse>(
    token,
    LIST_CUSTOM_TEMPLATES_QUERY,
    'fetch custom templates',
    {hubId},
  )

  return data.node?.contentGenerationBriefTemplates ?? []
}

export type CreateCustomTemplateInput = {
  category: string
  cmsHubId: string
  defaultModelId: string
  description: string
  imageUrl?: string
  inputFields: CustomTemplateInputFieldInput[]
  instructions: string
  label: string
}

type CreateCustomTemplateResponse = {
  createContentGenerationBriefTemplate?: CustomTemplate
}

const CREATE_CUSTOM_TEMPLATE_MUTATION = `mutation CreateContentGenerationBriefTemplate($input: CreateContentGenerationBriefTemplateInput!) {
  createContentGenerationBriefTemplate(input: $input) {
    ${CUSTOM_TEMPLATE_FIELDS}
  }
}`

/**
 * Create a custom template via the Amplience GraphQL API. `label`,
 * `description`, `instructions`, `inputFields`, `category`, `defaultModelId` and
 * `cmsHubId` are required; `imageUrl` is optional and only included when
 * present. Returns the created template.
 */
export async function createCustomTemplate(token: string, input: CreateCustomTemplateInput): Promise<CustomTemplate> {
  const mutationInput: Record<string, unknown> = {
    category: input.category,
    cmsHubId: input.cmsHubId,
    defaultModelId: input.defaultModelId,
    description: input.description,
    inputFields: input.inputFields,
    instructions: input.instructions,
    label: input.label,
  }

  if (input.imageUrl !== undefined) {
    mutationInput.imageUrl = input.imageUrl
  }

  const data = await graphqlRequest<CreateCustomTemplateResponse>(
    token,
    CREATE_CUSTOM_TEMPLATE_MUTATION,
    'create custom template',
    {input: mutationInput},
  )

  return data.createContentGenerationBriefTemplate as CustomTemplate
}

export type UpdateCustomTemplateInput = {
  category?: string
  defaultModelId?: string
  description?: string
  id: string
  imageUrl?: string
  inputFields?: CustomTemplateInputFieldInput[]
  instructions?: string
  label?: string
}

type UpdateCustomTemplateResponse = {
  updateContentGenerationBriefTemplate?: CustomTemplate
}

const UPDATE_CUSTOM_TEMPLATE_MUTATION = `mutation UpdateContentGenerationBriefTemplate($input: UpdateContentGenerationBriefTemplateInput!) {
  updateContentGenerationBriefTemplate(input: $input) {
    ${CUSTOM_TEMPLATE_FIELDS}
  }
}`

const UPDATE_OPTIONAL_FIELDS = [
  'category',
  'defaultModelId',
  'description',
  'imageUrl',
  'inputFields',
  'instructions',
  'label',
] as const

/**
 * Update a custom template via the Amplience GraphQL API. Only the `id` is
 * required; the remaining fields are optional and only the properties present on
 * `input` are included in the mutation input. Returns the updated template.
 */
export async function updateCustomTemplate(token: string, input: UpdateCustomTemplateInput): Promise<CustomTemplate> {
  const mutationInput: Record<string, unknown> = {id: input.id}

  for (const name of UPDATE_OPTIONAL_FIELDS) {
    if (input[name] !== undefined) {
      mutationInput[name] = input[name]
    }
  }

  const data = await graphqlRequest<UpdateCustomTemplateResponse>(
    token,
    UPDATE_CUSTOM_TEMPLATE_MUTATION,
    'update custom template',
    {input: mutationInput},
  )

  return data.updateContentGenerationBriefTemplate as CustomTemplate
}
