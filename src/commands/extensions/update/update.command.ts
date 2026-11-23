import {Flags} from '@oclif/core'

import type {Extension, ExtensionVisibility} from '../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {updateExtension} from '../extensions.service.js'
import {fetchExtension} from '../get/get.service.js'
import {renderUpdatedExtension} from './update.presenter.js'

type ResolvedExtensionFields = {
  description?: string
  icon?: string
  id: string
  label?: string
  url?: string
  visibility?: string
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class ExtensionsUpdate extends BaseCommandWithProfile<typeof ExtensionsUpdate> {
  static description = 'Update an extension on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --visibility PUBLIC`,
    `<%= config.bin %> <%= command.id %> --file ./extension.json`,
  ]
  static flags = {
    description: Flags.string({description: 'The new description of the extension.'}),
    file: Flags.string({
      description:
        'Path to an extension JSON file (as produced by "extensions get --json" or "extensions export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['description', 'icon', 'id', 'label', 'url', 'visibility'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    icon: Flags.string({description: 'The new icon URL of the extension.'}),
    id: Flags.string({description: 'The id of the extension to update.'}),
    label: Flags.string({description: 'The new label of the extension.'}),
    url: Flags.string({description: 'The new URL of the extension.'}),
    visibility: Flags.string({
      description: 'The new visibility of the extension.',
      options: ['PRIVATE', 'PUBLIC', 'UNLISTED'],
    }),
  }

  async run(): Promise<Extension> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const ownerHubId = await this.withProgress('Checking extension...', async () => {
      const entity = await fetchExtension(this.profile.token, fields.id)
      return entity?.cmsHub.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Extension "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update extension "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating extension...', () =>
      updateExtension(this.profile.token, {
        description: fields.description,
        icon: fields.icon,
        id: fields.id,
        label: fields.label,
        url: fields.url,
        visibility: fields.visibility as ExtensionVisibility | undefined,
      }),
    )

    this.log(renderUpdatedExtension(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedExtensionFields): boolean {
    return (
      fields.label !== undefined ||
      fields.description !== undefined ||
      fields.url !== undefined ||
      fields.icon !== undefined ||
      fields.visibility !== undefined
    )
  }

  /**
   * Interactively prompt for each updatable field, treating a blank answer as
   * "leave unchanged". Used when the command is run without any update flags so
   * the user can fill in only the fields they want to change.
   */
  private async promptForFields(id: string): Promise<ResolvedExtensionFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const description = blankToUndefined(await input({message: 'Description'}))
    const url = blankToUndefined(await input({message: 'URL'}))
    const icon = blankToUndefined(await input({message: 'Icon'}))

    return {description, icon, id, label, url, visibility: this.flags.visibility}
  }

  /**
   * Resolve the extension fields from the `--file` flag. The value may point at
   * an exported extension file or contain the raw JSON directly. Only `id` is
   * mandatory; at least one updatable property must also be present. Errors
   * (halting the command) when the data is not valid JSON or does not meet those
   * requirements.
   */
  private async resolveFromFile(): Promise<ResolvedExtensionFields> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Extension data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as Partial<Extension>

    if (typeof fileData?.id !== 'string') {
      return this.error(`Extension data from ${source} must contain an "id" string property`)
    }

    const fields: ResolvedExtensionFields = {
      description: typeof fileData.description === 'string' ? fileData.description : undefined,
      icon: typeof fileData.icon === 'string' ? fileData.icon : undefined,
      id: fileData.id,
      label: typeof fileData.label === 'string' ? fileData.label : undefined,
      url: typeof fileData.url === 'string' ? fileData.url : undefined,
      visibility: typeof fileData.visibility === 'string' ? fileData.visibility : undefined,
    }

    if (!this.hasUpdate(fields)) {
      return this.error(
        `Extension data from ${source} must contain "id" and at least one of "label", "description", "url", "icon" or "visibility"`,
      )
    }

    return fields
  }

  /**
   * Resolve the extension fields from the individual flags. Only `id` is
   * mandatory (prompted for when omitted); at least one updatable field must be
   * supplied so the user can update any subset without providing them all.
   */
  private async resolveFromFlags(): Promise<ResolvedExtensionFields> {
    const {description, icon, label, url, visibility} = this.flags

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension ID'}),
      required: true,
    })

    let fields: ResolvedExtensionFields = {description, icon, id, label, url, visibility}

    // No updatable field supplied as a flag. When running interactively, prompt
    // for each field so the user can change only the ones they want. When
    // non-interactive there is nothing to prompt, so require at least one field up front.
    if (!this.hasUpdate(fields) && this.isInteractive()) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error('Provide at least one field to update: --label, --description, --url, --icon or --visibility')
    }

    return fields
  }
}
