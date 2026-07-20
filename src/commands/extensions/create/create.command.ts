import {Flags} from '@oclif/core'

import type {Extension} from '../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {createExtension} from '../extensions.service.js'
import {renderCreatedExtension} from './create.presenter.js'

export default class ExtensionsCreate extends BaseCommandWithProfile<typeof ExtensionsCreate> {
  static description = 'Create an extension for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./exported-extension.json`,
    `<%= config.bin %> <%= command.id %> --label "The Label" --description "The description" --url "https://example.com" --icon "https://example.com/icon.png"`,
  ]
  static flags = {
    description: Flags.string({
      char: 'd',
      description: 'The description of the extension',
      exclusive: ['file'],
    }),
    file: Flags.string({
      char: 'F',
      description:
        'Path to an exported extension JSON file (or the raw contents) containing the label, description, url and icon',
      exclusive: ['description', 'icon', 'label', 'url'],
    }),
    force: Flags.boolean({
      description: 'Skip the confirmation prompt',
    }),
    icon: Flags.string({
      char: 'c',
      description: 'The icon URL of the extension',
      exclusive: ['file'],
    }),
    label: Flags.string({
      char: 'l',
      description: 'The label of the extension',
      exclusive: ['file'],
    }),
    url: Flags.string({
      char: 'u',
      description: 'The URL of the extension',
      exclusive: ['file'],
    }),
  }

  async run(): Promise<Extension> {
    const {flags} = this

    let description: string
    let icon: string
    let label: string
    let url: string

    if (flags.file === undefined) {
      // Properties supplied as individual flags. Prompt interactively for any
      // value that was not provided, or error when --force is used.
      label = (
        await this.resolveFlagValue('label', {
          prompt: () => input({message: 'Label'}),
          required: true,
        })
      ).value
      description = (
        await this.resolveFlagValue('description', {
          prompt: () => input({message: 'Description'}),
          required: true,
        })
      ).value
      url = (
        await this.resolveFlagValue('url', {
          prompt: () => input({message: 'URL'}),
          required: true,
        })
      ).value
      icon = (
        await this.resolveFlagValue('icon', {
          prompt: () => input({message: 'Icon'}),
          required: true,
        })
      ).value
    } else {
      // The `--file` flag may point at an exported extension file or contain the
      // raw JSON directly. `resolveFlagFile` reads the file when the value is a
      // path to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagFile('file', {required: true})

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(value ?? '')
      } catch {
        return this.error(`Extension data from ${source} is not valid JSON`)
      }

      const fileData = parsedFile as {description?: unknown; icon?: unknown; label?: unknown; url?: unknown}

      if (
        typeof fileData?.label !== 'string' ||
        typeof fileData?.description !== 'string' ||
        typeof fileData?.url !== 'string' ||
        typeof fileData?.icon !== 'string'
      ) {
        return this.error(
          `Extension data from ${source} must contain "label", "description", "url" and "icon" string properties`,
        )
      }

      label = fileData.label
      description = fileData.description
      url = fileData.url
      icon = fileData.icon
    }

    const confirmed = await this.confirm(`Are you sure you want to create extension "${label}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const created = await this.withProgress('Creating extension...', () =>
      createExtension(this.profile.token, {
        cmsHubId: this.profile.hubId,
        description,
        icon,
        label,
        url,
      }),
    )

    this.log(renderCreatedExtension(created))

    return created
  }
}
