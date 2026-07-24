import {Flags} from '@oclif/core'

import type {CustomTemplate, CustomTemplateInputFieldInput} from '../../../types/custom-templates.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {createCustomTemplate, parseCustomTemplateFile} from '../custom-templates.service.js'
import {renderCreatedCustomTemplate} from './create.presenter.js'

type ResolvedCreateFields = {
  category: string
  defaultModelId: string
  description: string
  imageUrl?: string
  inputFields: CustomTemplateInputFieldInput[]
  instructions: string
  label: string
}

export default class CustomTemplatesCreate extends BaseCommandWithProfile<typeof CustomTemplatesCreate> {
  static description = 'Create a custom template for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./template.json`,
    `<%= config.bin %> <%= command.id %> --label "My Template" --description "A template" --category "General Purpose" --instructions "Write copy" --default-model-id <model-id>`,
  ]
  static flags = {
    category: Flags.string({char: 'c', description: 'The category of the template', exclusive: ['file']}),
    'default-model-id': Flags.string({
      char: 'm',
      description: 'The id of the default model to use',
      exclusive: ['file'],
    }),
    description: Flags.string({char: 'd', description: 'The description of the template', exclusive: ['file']}),
    file: Flags.string({
      char: 'F',
      description:
        'Path to a custom template JSON file (as produced by "custom-templates get --json" or "custom-templates export"), or the raw contents',
      exclusive: ['category', 'default-model-id', 'description', 'image-url', 'instructions', 'label'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    'image-url': Flags.string({description: 'The image URL of the template', exclusive: ['file']}),
    instructions: Flags.string({char: 'n', description: 'The instructions for the template', exclusive: ['file']}),
    label: Flags.string({char: 'l', description: 'The label of the template', exclusive: ['file']}),
  }

  async run(): Promise<CustomTemplate> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to create custom template "${fields.label}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const created = await this.withProgress('Creating custom template...', () =>
      createCustomTemplate(this.profile.token, {
        category: fields.category,
        cmsHubId: this.profile.hubId,
        defaultModelId: fields.defaultModelId,
        description: fields.description,
        imageUrl: fields.imageUrl,
        inputFields: fields.inputFields,
        instructions: fields.instructions,
        label: fields.label,
      }),
    )

    this.log(renderCreatedCustomTemplate(created))

    return created
  }

  private async resolveFromFile(): Promise<ResolvedCreateFields> {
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

    if (
      typeof fields.label !== 'string' ||
      typeof fields.description !== 'string' ||
      typeof fields.category !== 'string'
    ) {
      return this.error(
        `Custom template data from ${source} must contain "label", "description" and "category" string properties`,
      )
    }

    if (typeof fields.instructions !== 'string') {
      return this.error(
        `Custom template data from ${source} must contain a "configuration.instructions" string property`,
      )
    }

    if (typeof fields.defaultModelId !== 'string') {
      return this.error(
        `Custom template data from ${source} must contain a "defaultModel.id" string property, or pass --default-model-id`,
      )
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
   * Resolve the create fields from the individual flags, prompting for any
   * required value that was omitted (or erroring under `--force`). Templates
   * created this way have no input fields; use `--file` to supply them.
   */
  private async resolveFromFlags(): Promise<ResolvedCreateFields> {
    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({message: 'Label'}),
      required: true,
    })
    const {value: description} = await this.resolveFlagValue('description', {
      prompt: () => input({message: 'Description'}),
      required: true,
    })
    const {value: category} = await this.resolveFlagValue('category', {
      prompt: () => input({message: 'Category'}),
      required: true,
    })
    const {value: instructions} = await this.resolveFlagValue('instructions', {
      prompt: () => input({message: 'Instructions'}),
      required: true,
    })
    const {value: defaultModelId} = await this.resolveFlagValue('default-model-id', {
      prompt: () => input({message: 'Default model id'}),
      required: true,
    })

    return {
      category,
      defaultModelId,
      description,
      imageUrl: this.flags['image-url'],
      inputFields: [],
      instructions,
      label,
    }
  }
}
