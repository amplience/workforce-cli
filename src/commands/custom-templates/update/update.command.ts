import {Flags} from '@oclif/core'

import type {CustomTemplate, CustomTemplateInputFieldInput} from '../../../types/custom-templates.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {parseCustomTemplateFile, updateCustomTemplate} from '../custom-templates.service.js'
import {fetchCustomTemplate} from '../get/get.service.js'
import {renderUpdatedCustomTemplate} from './update.presenter.js'

type ResolvedUpdateFields = {
  category?: string
  defaultModelId?: string
  description?: string
  id: string
  imageUrl?: string
  inputFields?: CustomTemplateInputFieldInput[]
  instructions?: string
  label?: string
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class CustomTemplatesUpdate extends BaseCommandWithProfile<typeof CustomTemplatesUpdate> {
  static description = 'Update a custom template on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --label "New label"`,
    `<%= config.bin %> <%= command.id %> --file ./template.json`,
  ]
  static flags = {
    category: Flags.string({description: 'The new category of the template.'}),
    'default-model-id': Flags.string({description: 'The new default model id of the template.'}),
    description: Flags.string({description: 'The new description of the template.'}),
    file: Flags.string({
      description:
        'Path to a custom template JSON file (as produced by "custom-templates get --json" or "custom-templates export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['category', 'default-model-id', 'description', 'id', 'image-url', 'instructions', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the custom template to update.'}),
    'image-url': Flags.string({description: 'The new image URL of the template.'}),
    instructions: Flags.string({description: 'The new instructions for the template.'}),
    label: Flags.string({description: 'The new label of the template.'}),
  }

  async run(): Promise<CustomTemplate> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const ownerHubId = await this.withProgress('Checking custom template...', async () => {
      const entity = await fetchCustomTemplate(this.profile.token, fields.id)
      return entity?.cmsHub?.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Custom template "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update custom template "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating custom template...', () =>
      updateCustomTemplate(this.profile.token, {
        category: fields.category,
        defaultModelId: fields.defaultModelId,
        description: fields.description,
        id: fields.id,
        imageUrl: fields.imageUrl,
        inputFields: fields.inputFields,
        instructions: fields.instructions,
        label: fields.label,
      }),
    )

    this.log(renderUpdatedCustomTemplate(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedUpdateFields): boolean {
    return (
      fields.label !== undefined ||
      fields.description !== undefined ||
      fields.category !== undefined ||
      fields.instructions !== undefined ||
      fields.imageUrl !== undefined ||
      fields.defaultModelId !== undefined ||
      fields.inputFields !== undefined
    )
  }

  /**
   * Interactively prompt for each updatable scalar field, treating a blank
   * answer as "leave unchanged". Used when the command is run without any update
   * flags. Input fields are not prompted for; use `--file` to change them.
   */
  private async promptForFields(id: string): Promise<ResolvedUpdateFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const description = blankToUndefined(await input({message: 'Description'}))
    const category = blankToUndefined(await input({message: 'Category'}))
    const instructions = blankToUndefined(await input({message: 'Instructions'}))
    const imageUrl = blankToUndefined(await input({message: 'Image URL'}))
    const defaultModelId = blankToUndefined(await input({message: 'Default model id'}))

    return {category, defaultModelId, description, id, imageUrl, instructions, label}
  }

  /**
   * Resolve the update fields from the `--file` flag. The value may point at an
   * exported/get template file or contain the raw JSON directly. Only `id` is
   * mandatory; at least one updatable property must also be present.
   */
  private async resolveFromFile(): Promise<ResolvedUpdateFields> {
    const {source, value} = await this.resolveFlagFile('file', {required: true})

    let parsed: unknown
    try {
      parsed = JSON.parse(value ?? '')
    } catch {
      return this.error(`Custom template data from ${source} is not valid JSON`)
    }

    let fields: ReturnType<typeof parseCustomTemplateFile>
    try {
      fields = parseCustomTemplateFile(parsed)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Invalid input fields in ${source}`)
    }

    if (typeof fields.id !== 'string') {
      return this.error(`Custom template data from ${source} must contain an "id" string property`)
    }

    const resolved: ResolvedUpdateFields = {
      category: fields.category,
      defaultModelId: fields.defaultModelId,
      description: fields.description,
      id: fields.id,
      imageUrl: fields.imageUrl,
      inputFields: fields.inputFields,
      instructions: fields.instructions,
      label: fields.label,
    }

    if (!this.hasUpdate(resolved)) {
      return this.error(
        `Custom template data from ${source} must contain "id" and at least one updatable property (label, description, category, instructions, imageUrl, defaultModel or configuration)`,
      )
    }

    return resolved
  }

  /**
   * Resolve the update fields from the individual flags. Only `id` is mandatory
   * (prompted for when omitted); at least one updatable field must be supplied.
   * In interactive mode the user is prompted for each field so they can change
   * any subset.
   */
  private async resolveFromFlags(): Promise<ResolvedUpdateFields> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Custom template ID'}),
      required: true,
    })

    let fields: ResolvedUpdateFields = {
      category: this.flags.category,
      defaultModelId: this.flags['default-model-id'],
      description: this.flags.description,
      id,
      imageUrl: this.flags['image-url'],
      instructions: this.flags.instructions,
      label: this.flags.label,
    }

    if (!this.hasUpdate(fields) && this.isInteractive()) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error(
        'Provide at least one field to update: --label, --description, --category, --instructions, --image-url or --default-model-id',
      )
    }

    return fields
  }
}
