import {Flags} from '@oclif/core'

import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {updateContentGenerationTone} from '../tones.service.js'
import {renderUpdatedTone} from './update.presenter.js'

type ResolvedToneFields = {
  description?: string
  id: string
  label?: string
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class TonesUpdate extends BaseCommandWithProfile<typeof TonesUpdate> {
  static description = 'Update a tone of voice for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --description "New description"`,
    `<%= config.bin %> <%= command.id %> --file ./tone.json`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The new description of the tone of voice'}),
    file: Flags.string({
      char: 'F',
      description:
        'Path to a JSON file (or the raw contents) containing the tone data to update, instead of passing the other flags',
      exclusive: ['description', 'id', 'label'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the tone of voice to update'}),
    label: Flags.string({char: 'l', description: 'The new label of the tone of voice'}),
  }

  async run(): Promise<Tone> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to update tone "${fields.id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const updated = await this.withProgress('Updating tone of voice...', () =>
      updateContentGenerationTone(this.profile.token, fields),
    )

    this.log(renderUpdatedTone(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedToneFields): boolean {
    return fields.label !== undefined || fields.description !== undefined
  }

  /**
   * Interactively prompt for the updatable fields (label and description),
   * treating a blank answer as "leave unchanged". Used when the command is run
   * without any update flags so the user can fill in only the fields they want
   * to change.
   */
  private async promptForFields(id: string): Promise<ResolvedToneFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const description = blankToUndefined(await input({message: 'Description'}))

    return {description, id, label}
  }

  /**
   * Resolve the tone fields from the `--file` flag. The value may point at a
   * file or contain the raw JSON directly. Only `id` is mandatory; at least one
   * updatable property must also be present. Errors (halting the command) when
   * the data is not valid JSON or does not meet those requirements.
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

    if (typeof fileData?.id !== 'string') {
      return this.error(`Tone data from ${source} must contain an "id" string property`)
    }

    const fields: ResolvedToneFields = {
      description: typeof fileData.description === 'string' ? fileData.description : undefined,
      id: fileData.id,
      label: typeof fileData.label === 'string' ? fileData.label : undefined,
    }

    if (!this.hasUpdate(fields)) {
      return this.error(`Tone data from ${source} must contain "id" and at least one of "label" or "description"`)
    }

    return fields
  }

  /**
   * Resolve the tone fields from the individual flags. Only `id` is mandatory
   * (prompted for when omitted). When no updatable field is supplied and the
   * command is interactive, the fields are prompted for; in non-interactive mode
   * at least one field must be supplied up front.
   */
  private async resolveFromFlags(): Promise<ResolvedToneFields> {
    const {flags} = this

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    let fields: ResolvedToneFields = {
      description: flags.description,
      id,
      label: flags.label,
    }

    // No updatable field supplied as a flag. When running interactively, prompt
    // for the fields so the user can change only the ones they want. In
    // non-interactive mode (--force) there is nothing to prompt, so require at
    // least one field up front.
    if (!this.hasUpdate(fields) && !this.flags.force) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error('Provide at least one field to update: --label or --description')
    }

    return fields
  }
}
