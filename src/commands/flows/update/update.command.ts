import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchContentFlow, updateContentFlow, UpdatedFlow, UpdateFlowInput} from '../flows.service.js'
import {renderUpdatedFlow} from './update.presenter.js'

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class FlowsUpdate extends BaseCommandWithProfile<typeof FlowsUpdate> {
  static description = 'Update a content flow on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --file ./flow.json`,
  ]
  static flags = {
    description: Flags.string({description: 'The new description of the content flow.'}),
    file: Flags.string({
      description:
        'Path to a content flow JSON file (as produced by "flows get --json" or "flows export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['id', 'label', 'description', 'flow'],
    }),
    flow: Flags.string({
      description: 'The new flow definition as an escaped JSON string, or a path to a file containing it.',
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the content flow to update.'}),
    label: Flags.string({description: 'The new label of the content flow.'}),
  }

  async run(): Promise<UpdatedFlow> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const existing = await this.withProgress('Checking flow...', () => fetchContentFlow(this.profile.token, fields.id))

    if (existing?.cmsHub?.id !== this.profile.hubId) {
      this.error(`Flow "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update flow "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating flow...', () => updateContentFlow(this.profile.token, fields))

    this.log(renderUpdatedFlow(updated))

    return updated
  }

  /**
   * Decode an escaped `--flow` JSON string (the same representation used inside
   * an exported flow file) into the raw flow JSON, erroring (and halting the
   * command) when it is not a valid escaped JSON string.
   */
  private decodeFlow(flow: string): string {
    let decodedFlow: unknown
    try {
      decodedFlow = JSON.parse(flow)
    } catch {
      return this.error('The --flow value is not valid escaped JSON')
    }

    if (typeof decodedFlow !== 'string') {
      return this.error('The --flow value must be an escaped JSON string')
    }

    return decodedFlow
  }

  /**
   * Resolve the flow fields from the `--file` flag. The value may point at an
   * exported flow file or contain the raw JSON directly. Errors (halting the
   * command) when the data is not valid JSON or is missing required properties.
   */
  private async resolveFromFile(): Promise<UpdateFlowInput> {
    // The `--file` flag may point at an exported flow file or contain the raw
    // JSON directly. `resolveFlagFile` reads the file when the value is a path
    // to one, otherwise it uses the value as-is.
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Flow data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as UpdatedFlow

    if (
      typeof fileData?.id !== 'string' ||
      typeof fileData?.label !== 'string' ||
      typeof fileData?.description !== 'string' ||
      typeof fileData?.flow !== 'string'
    ) {
      return this.error(
        `Flow data from ${source} must contain "id", "label", "description" and "flow" string properties`,
      )
    }

    return {
      description: fileData.description,
      flow: fileData.flow,
      id: fileData.id,
      label: fileData.label,
    }
  }

  /**
   * Resolve the flow fields from the individual flags. Only `id` is mandatory
   * (prompted for when omitted). When no updatable field is supplied and the
   * command is interactive (not --force or --json), prompt for each field,
   * treating a blank answer as "leave unchanged". Only the provided fields are
   * returned so only they are sent in the update.
   */
  private async resolveFromFlags(): Promise<UpdateFlowInput> {
    let {description, flow, label} = this.flags

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    // When none of the optional fields are supplied as flags, prompt for each
    // of them interactively so the user can enter the new values. A blank
    // answer is treated as "leave unchanged" and omitted from the update.
    // Prompting is skipped when non-interactive, where only the flags actually provided are sent.
    const promptForOptional =
      label === undefined && description === undefined && flow === undefined && this.isInteractive()

    if (promptForOptional) {
      label = blankToUndefined((await this.resolveFlagValue('label', {prompt: () => input({message: 'Label'})})).value)

      description = blankToUndefined(
        (await this.resolveFlagValue('description', {prompt: () => input({message: 'Description'})})).value,
      )

      // `--flow` is an escaped JSON string, or a path to a file containing it.
      // `resolveFlagFile` reads the file when the value is a path to one,
      // otherwise it uses the value as-is.
      flow = blankToUndefined(
        (await this.resolveFlagFile('flow', {prompt: () => input({message: 'Flow (escaped JSON or file path)'})}))
          .value,
      )
    } else if (flow !== undefined) {
      // `--flow` was supplied as a flag. It may be an escaped JSON string, or a
      // path to a file containing it; `resolveFlagFile` reads the file when the
      // value is a path to one, otherwise it uses the value as-is.
      flow = (await this.resolveFlagFile('flow')).value
    }

    return {
      description,
      flow: flow === undefined ? undefined : this.decodeFlow(flow),
      id,
      label,
    }
  }
}
