import {Flags} from '@oclif/core'

import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {createContentGenerationTone} from '../tones.service.js'
import {renderCreatedTone} from './create.presenter.js'

export default class TonesCreate extends BaseCommandWithProfile<typeof TonesCreate> {
  static description = 'Create a tone of voice for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./exported-tone.json`,
    `<%= config.bin %> <%= command.id %> --label "The Label" --description "The description"`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The description of the tone of voice', exclusive: ['file']}),
    file: Flags.string({
      char: 'F',
      description: 'Path to an exported tone JSON file (or the raw contents) containing the label and description',
      exclusive: ['description', 'label'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    label: Flags.string({char: 'l', description: 'The label of the tone of voice', exclusive: ['file']}),
  }

  async run(): Promise<Tone> {
    const {flags} = this

    let description: string
    let label: string

    if (flags.file === undefined) {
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
    } else {
      // The `--file` flag may point at an exported tone file or contain the raw
      // JSON directly. `resolveFlagFile` reads the file when the value is a path
      // to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagFile('file', {required: true})

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(value ?? '')
      } catch {
        return this.error(`Tone data from ${source} is not valid JSON`)
      }

      const fileData = parsedFile as {description?: unknown; label?: unknown}

      if (typeof fileData?.label !== 'string' || typeof fileData?.description !== 'string') {
        return this.error(`Tone data from ${source} must contain "label" and "description" string properties`)
      }

      label = fileData.label
      description = fileData.description
    }

    const confirmed = await this.confirm(`Are you sure you want to create tone "${label}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const created = await this.withProgress('Creating tone of voice...', () =>
      createContentGenerationTone(this.profile.token, {
        cmsHubId: this.profile.hubId,
        description,
        label,
      }),
    )

    this.log(renderCreatedTone(created))

    return created
  }
}
