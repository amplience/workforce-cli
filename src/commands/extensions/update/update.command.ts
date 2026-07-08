import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'

import type {Extension, ExtensionVisibility} from '../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {updateExtension} from '../extensions.service.js'
import {renderUpdatedExtension} from './update.presenter.js'

export default class ExtensionsUpdate extends BaseCommandWithProfile<typeof ExtensionsUpdate> {
  static description = 'Update an extension for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm`,
    `<%= config.bin %> <%= command.id %> --file ./extension.json`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The new description of the extension'}),
    file: Flags.string({
      char: 'F',
      description:
        'Path to a JSON file (or the raw contents) containing the extension data to update, instead of passing the other flags',
      exclusive: ['description', 'icon', 'id', 'label', 'url', 'visibility'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    icon: Flags.string({char: 'c', description: 'The new icon URL of the extension'}),
    id: Flags.string({char: 'i', description: 'The id of the extension to update'}),
    label: Flags.string({char: 'l', description: 'The new label of the extension'}),
    url: Flags.string({char: 'u', description: 'The new URL of the extension'}),
    visibility: Flags.string({
      description: 'The new visibility of the extension',
      options: ['PRIVATE', 'PUBLIC', 'UNLISTED'],
    }),
  }

  async run(): Promise<Extension> {
    let {description, icon, id, label, url, visibility} = this.flags

    if (this.flags.file === undefined) {
      id = (
        await this.resolveFlagValue('id', {
          prompt: () => input({message: 'Id'}),
          required: true,
        })
      ).value

      // When none of the optional fields are supplied as flags, prompt for them
      // interactively (or error under --force) so the user can enter the new
      // values.
      if (
        label === undefined &&
        description === undefined &&
        url === undefined &&
        icon === undefined &&
        visibility === undefined
      ) {
        label = (
          await this.resolveFlagValue('label', {
            prompt: () => input({message: 'Label'}),
          })
        ).value

        description = (
          await this.resolveFlagValue('description', {
            prompt: () => input({message: 'Description'}),
          })
        ).value

        url = (
          await this.resolveFlagValue('url', {
            prompt: () => input({message: 'URL'}),
          })
        ).value

        icon = (
          await this.resolveFlagValue('icon', {
            prompt: () => input({message: 'Icon'}),
          })
        ).value
      }
    } else {
      const fileData = await this.resolveFromFile()
      ;({description, icon, id, label, url, visibility} = fileData)
    }

    const confirmed = await this.confirm(`Are you sure you want to update extension "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const updated = await updateExtension(this.profile.token, {
      description,
      icon,
      id,
      label,
      url,
      visibility: visibility as ExtensionVisibility | undefined,
    })

    this.log(renderUpdatedExtension(updated))

    return updated
  }

  /**
   * Resolve the extension fields from the `--file` flag. The value may point at
   * an exported extension file or contain the raw JSON directly; `resolveFlagFile`
   * reads the file when the value is a path to one, otherwise it uses the value
   * as-is. Errors (halting the command) when the data is not valid JSON or is
   * missing required string properties.
   */
  private async resolveFromFile(): Promise<{
    description: string
    icon: string
    id: string
    label: string
    url: string
    visibility?: string
  }> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Extension data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as Partial<Extension>

    if (
      typeof fileData?.id !== 'string' ||
      typeof fileData?.label !== 'string' ||
      typeof fileData?.description !== 'string' ||
      typeof fileData?.url !== 'string' ||
      typeof fileData?.icon !== 'string'
    ) {
      return this.error(
        `Extension data from ${source} must contain "id", "label", "description", "url" and "icon" string properties`,
      )
    }

    return {
      description: fileData.description,
      icon: fileData.icon,
      id: fileData.id,
      label: fileData.label,
      url: fileData.url,
      visibility: typeof fileData.visibility === 'string' ? fileData.visibility : undefined,
    }
  }
}
