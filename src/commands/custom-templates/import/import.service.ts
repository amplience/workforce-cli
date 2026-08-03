import type {CustomTemplate, CustomTemplateInputFieldInput} from '../../../types/custom-templates.js'
import type {ImportAction} from '../../../types/import.js'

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

export type SkipReason = 'duplicate-existing' | 'duplicate-import'

export type TemplateImportResult = {
  action: ImportAction
  error?: string
  id?: string
  label: string
  reason?: SkipReason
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
 * Find the labels that appear more than once in a list of templates. Duplicated
 * labels are ambiguous — we cannot tell which template to match against — so
 * templates carrying them are ignored on import rather than created or updated.
 */
export function findDuplicateLabels(templates: ImportTemplate[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const {label} of templates) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

export type ExistingTemplates = {
  /** Labels that map to exactly one existing hub-specific template, keyed by label. */
  byLabel: Map<string, CustomTemplate>
  /** Labels shared by more than one existing hub-specific template, which are ignored on import. */
  duplicateLabels: Set<string>
}

/**
 * Fetch the hub's own custom templates, split into those with a unique label and
 * the set of labels shared by more than one template. Globally installed
 * templates are excluded because they belong to no single hub and cannot be
 * updated here; only hub-specific templates are matched. A label used by more
 * than one hub-specific template is ambiguous, so imported templates with that
 * label are ignored rather than updating an arbitrary match.
 */
export async function fetchExistingTemplates(token: string, hubId: string): Promise<ExistingTemplates> {
  const templates = await fetchCustomTemplates(token, hubId)
  const hubTemplates = templates.filter((template) => isHubSpecificTemplate(template, hubId))

  const counts = new Map<string, number>()
  for (const template of hubTemplates) {
    counts.set(template.label, (counts.get(template.label) ?? 0) + 1)
  }

  const byLabel = new Map<string, CustomTemplate>()
  const duplicateLabels = new Set<string>()
  for (const template of hubTemplates) {
    if ((counts.get(template.label) ?? 0) > 1) {
      duplicateLabels.add(template.label)
    } else {
      byLabel.set(template.label, template)
    }
  }

  return {byLabel, duplicateLabels}
}

export type ImportContext = {
  dryRun: boolean
  duplicateExistingLabels: Set<string>
  duplicateImportLabels: Set<string>
  existingByLabel: Map<string, CustomTemplate>
  hubId: string
  token: string
}

export function createImportContext(options: ImportContext): ImportContext {
  return options
}

/**
 * Import a single custom template, matching by label. A template is ignored when
 * its label appears more than once in the import data or in the hub's existing
 * templates, because the match is ambiguous. Otherwise, when a hub-specific
 * template with the same label already exists it is updated in place; otherwise
 * it is created. The template's `defaultModel.id` is used directly because LLM
 * model ids are global (not hub-specific). When `dryRun` is set the outcome is
 * computed without calling the API.
 */
export async function importTemplate(context: ImportContext, template: ImportTemplate): Promise<TemplateImportResult> {
  const {dryRun, duplicateExistingLabels, duplicateImportLabels, existingByLabel, hubId, token} = context

  if (duplicateImportLabels.has(template.label)) {
    return {action: 'skipped', label: template.label, reason: 'duplicate-import'}
  }

  if (duplicateExistingLabels.has(template.label)) {
    return {action: 'skipped', label: template.label, reason: 'duplicate-existing'}
  }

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
