import type {
  CustomTemplate,
  CustomTemplateInputField,
  CustomTemplateInputFieldInput,
} from '../../../types/custom-templates.js'
import type {Decision, ExistingIndex, ImporterDefinition, ImporterTransport} from '../importer.js'

import {buildExistingIndex} from '../engine.js'

/** A custom template as read from an exported dependency file. */
export type TemplateImportItem = {
  category?: null | string
  cmsHub?: null | {id: string}
  configuration?: {inputFields?: CustomTemplateInputField[]; instructions?: null | string}
  defaultModel?: null | {id: string}
  description?: null | string
  id?: string
  imageUrl?: null | string
  label: string
}

export type TemplateCreateInput = {
  category: string
  cmsHubId: string
  defaultModelId: string
  description: string
  imageUrl?: string
  inputFields: CustomTemplateInputFieldInput[]
  instructions: string
  label: string
}
export type TemplateUpdateInput = {
  category?: string
  defaultModelId?: string
  description?: string
  id: string
  imageUrl?: string
  inputFields?: CustomTemplateInputFieldInput[]
  instructions?: string
  label?: string
}
export type TemplateTransport = ImporterTransport<CustomTemplate, TemplateCreateInput, TemplateUpdateInput>

const FIELD_TYPENAME_PREFIX = 'ContentGenerationBriefTemplate'
const FIELD_TYPENAME_SUFFIX = 'Field'

/** Derive the create/update wrapper key for an input field from its API `__typename`. */
function inputFieldKey(typename: string, fieldName: string): string {
  if (
    typeof typename !== 'string' ||
    !typename.startsWith(FIELD_TYPENAME_PREFIX) ||
    !typename.endsWith(FIELD_TYPENAME_SUFFIX)
  ) {
    throw new Error(`Unsupported input field type "${typename}" for field "${fieldName}"`)
  }

  const middle = typename.slice(FIELD_TYPENAME_PREFIX.length, typename.length - FIELD_TYPENAME_SUFFIX.length)
  if (middle.length === 0) {
    throw new Error(`Unsupported input field type "${typename}" for field "${fieldName}"`)
  }

  return middle.charAt(0).toLowerCase() + middle.slice(1)
}

/** Convert the API `configuration.inputFields` into the wrapped create/update shape. */
function toInputFields(fields: CustomTemplateInputField[] | undefined): CustomTemplateInputFieldInput[] {
  return (fields ?? []).map((field) => {
    const key = inputFieldKey(field.__typename, field.name)
    const inner: {format?: string; label: string; name: string} = {label: field.label, name: field.name}
    if (field.format !== undefined) {
      inner.format = field.format
    }

    return {[key]: inner} as CustomTemplateInputFieldInput
  })
}

function toItem(parsed: unknown, location: string): TemplateImportItem {
  const data = parsed as TemplateImportItem
  if (typeof data?.label !== 'string') {
    throw new TypeError(`${location} must contain a "label" string property`)
  }

  return data
}

/**
 * Importer for custom (brief) templates — matched by label among the hub's own
 * templates. `defaultModel.id` is a global AI-model id and is used unchanged. A
 * template with a `null` cmsHub is public — globally installed on every hub — so
 * its id is referenced as-is without creating or updating anything.
 */
export function createCustomTemplateImporter(
  transport: TemplateTransport,
  hubId: string,
  parse: (contents: string) => TemplateImportItem[],
): ImporterDefinition<TemplateImportItem, CustomTemplate, TemplateCreateInput, TemplateUpdateInput> {
  async function loadExisting(): Promise<ExistingIndex<CustomTemplate>> {
    const templates = await transport.list()
    const hubTemplates = templates.filter((template) => template.cmsHub !== null && template.cmsHub.id === hubId)
    return buildExistingIndex(hubTemplates, (template) => template.label)
  }

  const decide = (item: TemplateImportItem, existing: CustomTemplate | undefined): Decision<CustomTemplate> => {
    if (item.cmsHub === null) {
      return {
        existing: {id: item.id} as CustomTemplate,
        kind: 'reuse',
        reason: 'managed externally - public template available on every hub',
      }
    }

    return existing === undefined ? {kind: 'create'} : {existing, kind: 'update'}
  }

  return {
    buildCreate: (item) => ({
      category: item.category ?? '',
      cmsHubId: hubId,
      defaultModelId: item.defaultModel?.id ?? '',
      description: item.description ?? '',
      imageUrl: item.imageUrl ?? undefined,
      inputFields: toInputFields(item.configuration?.inputFields),
      instructions: item.configuration?.instructions ?? '',
      label: item.label,
    }),
    buildUpdate: (item, existing) => ({
      category: item.category ?? undefined,
      defaultModelId: item.defaultModel?.id ?? undefined,
      description: item.description ?? undefined,
      id: existing.id,
      imageUrl: item.imageUrl ?? undefined,
      inputFields: toInputFields(item.configuration?.inputFields),
      instructions: item.configuration?.instructions ?? undefined,
      label: item.label,
    }),
    decide,
    existingKey: (entity) => entity.label,
    kind: 'custom-template',
    label: (item) => item.label,
    loadExisting,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}

export {toItem as toTemplateItem}
