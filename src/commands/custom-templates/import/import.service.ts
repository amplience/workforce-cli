import type {CustomTemplate, CustomTemplateInputFieldInput} from '../../../types/custom-templates.js'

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

export type TemplateImportAction = 'created' | 'failed' | 'updated'

export type TemplateImportResult = {
  action: TemplateImportAction
  error?: string
  id?: string
  label: string
}

/**
 * Parse the contents of an import file into custom template objects. The file
 * may be either a JSON array of templates or newline-delimited JSON (`.jsonl`)
 * with one template per line, as produced by `custom-templates export`.
 */
export function parseTemplates(contents: string): ImportTemplate[] {
  return parseImportFile(contents, toImportTemplate, {
    arrayTypeError: 'File must contain a JSON array of custom templates',
  })
}

/**
 * Validate a parsed value as a custom template and normalise it into an
 * `ImportTemplate`. `location` describes where the value came from (e.g. a line
 * or array index) and is used in error messages. `defaultModel.id` is used
 * directly because LLM model ids are global (not hub-specific), so an exported
 * template's model id is valid on any target hub.
 */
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

/**
 * Fetch the hub's own custom templates indexed by label, used to detect whether
 * an imported template already exists. Globally installed templates are excluded
 * because they belong to no single hub and cannot be updated here; only
 * hub-specific templates are matched. When two templates share a label the first
 * one wins.
 */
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

export type ImportContext = {
  dryRun: boolean
  existingByLabel: Map<string, CustomTemplate>
  hubId: string
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single custom template, matching by label. When a hub-specific
 * template with the same label already exists it is updated in place; otherwise
 * it is created. The template's `defaultModel.id` is used directly because LLM
 * model ids are global (not hub-specific). When `dryRun` is set the outcome is
 * computed without calling the API.
 */
export async function importTemplate(context: ImportContext, template: ImportTemplate): Promise<TemplateImportResult> {
  const {dryRun, existingByLabel, hubId, token} = context

  const existing = existingByLabel.get(template.label)

  try {
    if (existing) {
      if (dryRun) {
        return {action: 'updated', id: existing.id, label: template.label}
      }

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

    if (dryRun) {
      return {action: 'created', label: template.label}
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
