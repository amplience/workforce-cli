import type {CustomTemplate, CustomTemplateInputFieldInput} from '../../../types/custom-templates.js'
import type {ImportResult} from '../../../types/import.js'

import {parseImportFile} from '../../../lib/import/parse-import-file.js'
import {
  createCustomTemplate,
  fetchCustomTemplates,
  isHubSpecificTemplate,
  parseCustomTemplateFile,
  updateCustomTemplate,
} from '../custom-templates.service.js'

export type ImportTemplate = {
  category: string
  defaultModelId: string
  description: string
  imageUrl?: string
  inputFields: CustomTemplateInputFieldInput[]
  instructions: string
  label: string
}

export type TemplatePlan = {
  action: 'create' | 'update'
  existing?: CustomTemplate
  template: ImportTemplate
}

export function parseTemplates(contents: string): ImportTemplate[] {
  return parseImportFile(contents, toImportTemplate, {
    arrayTypeError: 'File must contain a JSON array of custom templates',
  })
}

function toImportTemplate(parsed: unknown, location: string): ImportTemplate {
  let fields
  try {
    fields = parseCustomTemplateFile(parsed)
  } catch (error) {
    throw new Error(`${location}: ${error instanceof Error ? error.message : 'invalid custom template'}`)
  }

  if (fields.label === undefined || fields.description === undefined || fields.category === undefined) {
    throw new TypeError(`${location} must contain "label", "description" and "category" string properties`)
  }

  if (fields.instructions === undefined) {
    throw new TypeError(`${location} must contain a "configuration.instructions" string property`)
  }

  if (fields.defaultModelId === undefined) {
    throw new TypeError(`${location} must contain a "defaultModel.id" string property`)
  }

  return {
    category: fields.category,
    defaultModelId: fields.defaultModelId,
    description: fields.description,
    imageUrl: fields.imageUrl,
    inputFields: fields.inputFields ?? [],
    instructions: fields.instructions,
    label: fields.label,
  }
}

export async function fetchExistingTemplatesByLabel(
  token: string,
  hubId: string,
): Promise<Map<string, CustomTemplate>> {
  const templates = await fetchCustomTemplates(token, hubId)

  const byLabel = new Map<string, CustomTemplate>()
  for (const template of templates) {
    if (isHubSpecificTemplate(template, hubId) && !byLabel.has(template.label)) {
      byLabel.set(template.label, template)
    }
  }

  return byLabel
}

export function planTemplateImport(
  templates: ImportTemplate[],
  existingByLabel: Map<string, CustomTemplate>,
): TemplatePlan[] {
  return templates.map((template) => {
    const existing = existingByLabel.get(template.label)
    return existing ? {action: 'update', existing, template} : {action: 'create', template}
  })
}

export function toPlannedResult(plan: TemplatePlan): ImportResult {
  if (plan.action === 'update') {
    return {action: 'updated', id: plan.existing?.id, label: plan.template.label}
  }

  return {action: 'created', label: plan.template.label}
}

export async function applyTemplatePlan(token: string, hubId: string, plan: TemplatePlan): Promise<ImportResult> {
  const {existing, template} = plan

  try {
    if (plan.action === 'update' && existing !== undefined) {
      const updated = await updateCustomTemplate(token, {
        category: template.category,
        defaultModelId: template.defaultModelId,
        description: template.description,
        id: existing.id,
        imageUrl: template.imageUrl,
        inputFields: template.inputFields,
        instructions: template.instructions,
        label: template.label,
      })
      return {action: 'updated', id: updated.id, label: template.label}
    }

    const created = await createCustomTemplate(token, {
      category: template.category,
      cmsHubId: hubId,
      defaultModelId: template.defaultModelId,
      description: template.description,
      imageUrl: template.imageUrl,
      inputFields: template.inputFields,
      instructions: template.instructions,
      label: template.label,
    })
    return {action: 'created', id: created.id, label: template.label}
  } catch (error) {
    return {
      action: 'failed',
      error: error instanceof Error ? error.message : String(error),
      ...(existing && {id: existing.id}),
      label: template.label,
    }
  }
}
