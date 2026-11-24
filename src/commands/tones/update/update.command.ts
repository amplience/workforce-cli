import {Flags} from '@oclif/core'

import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchAllContentGenerationTones, updateContentGenerationTone} from '../tones.service.js'
import {renderUpdatedTone} from './update.presenter.js'

type ResolvedToneFields = {
  description: string
  id: string
  label: string
}

export default class TonesUpdate extends BaseCommandWithProfile<typeof TonesUpdate> {
  static deprecationOptions = {
    message: '⚠️ Tones commands are deprecated and will be removed in a future release.',
  }
  static description = 'Update a tone of voice on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --label "New label" --description "New description"`,
    `<%= config.bin %> <%= command.id %> --file ./tone.json`,
  ]
  static flags = {
    description: Flags.string({description: 'The new description of the tone of voice.'}),
    file: Flags.string({
      description:
        'Path to a tone of voice JSON file (as produced by "tones list --json" or "tones export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['description', 'id', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the tone of voice to update.'}),
    label: Flags.string({description: 'The new label of the tone of voice.'}),
  }
  static state = 'deprecated'

  async run(): Promise<Tone> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const hubTones = await this.withProgress('Checking tone of voice...', () =>
      fetchAllContentGenerationTones(this.profile.token, this.profile.hubId),
    )

    if (!hubTones.some((tone) => tone.id === fields.id)) {
      this.error(`Tone of voice "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update tone "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating tone of voice...', () =>
      updateContentGenerationTone(this.profile.token, fields),
    )

    this.log(renderUpdatedTone(updated))

    return updated
  }

  /**
   * Resolve the tone fields from the `--file` flag. The value may point at a
   * file or contain the raw JSON directly. All of `id`, `label` and
   * `description` are required — the API rejects a partial update. Errors
   * (halting the command) when the data is not valid JSON or is missing any of
   * them.
   */
  private async resolveFromFile(): Promise<ResolvedToneFields> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Tone data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as {description?: unknown; id?: unknown; label?: unknown}

    if (
      typeof fileData?.id !== 'string' ||
      typeof fileData?.label !== 'string' ||
      typeof fileData?.description !== 'string'
    ) {
      return this.error(`Tone data from ${source} must contain "id", "label" and "description" string properties`)
    }

    return {description: fileData.description, id: fileData.id, label: fileData.label}
  }

  /**
   * Resolve the tone fields from the individual flags. All of `id`, `label` and
   * `description` are required (prompted for when omitted) because the API
   * rejects a partial update.
   */
  private async resolveFromFlags(): Promise<ResolvedToneFields> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Tone ID'}),
      required: true,
    })

    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({message: 'Label'}),
      required: true,
    })

    const {value: description} = await this.resolveFlagValue('description', {
      prompt: () => input({message: 'Description'}),
      required: true,
    })

    return {description, id, label}
  }
}
