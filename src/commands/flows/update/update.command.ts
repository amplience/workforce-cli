import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {updateContentFlow, UpdatedFlow} from '../flows.service.js'
import {renderUpdatedFlow} from './update.presenter.js'

export default class FlowsUpdate extends BaseCommandWithProfile<typeof FlowsUpdate> {
  static description = 'Update a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --file ./flow.json`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The new description of the content flow'}),
    file: Flags.string({
      char: 'F',
      description: 'Path to a JSON file containing the flow data to update, instead of passing the other flags',
      exclusive: ['id', 'label', 'description', 'flow'],
    }),
    flow: Flags.string({char: 'f', description: 'The new flow JSON'}),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the content flow to update'}),
    label: Flags.string({char: 'l', description: 'The new label of the content flow'}),
  }

  async run(): Promise<UpdatedFlow> {
    let {description, flow, id, label} = this.flags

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
      if (label === undefined && description === undefined && flow === undefined) {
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

        flow = (
          await this.resolveFlagValue('flow', {
            prompt: () => input({message: 'Flow (escaped JSON)'}),
          })
        ).value
      }

      // `--flow` (or the prompt) is an escaped JSON string, so decode it before
      // sending, matching the behaviour of `flows create`.
      if (flow !== undefined) {
        let decodedFlow: unknown
        try {
          decodedFlow = JSON.parse(flow)
        } catch {
          return this.error('The --flow value is not valid escaped JSON')
        }

        if (typeof decodedFlow !== 'string') {
          return this.error('The --flow value must be an escaped JSON string')
        }

        flow = decodedFlow
      }
    } else {
      // The `--file` flag may point at an exported flow file or contain the raw
      // JSON directly. `resolveFlagValue` reads the file when the value is a
      // path to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagValue('file', {checkFile: true})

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

      id = fileData.id
      label = fileData.label
      description = fileData.description
      flow = fileData.flow
    }

    const confirmed = await this.confirm(`Are you sure you want to update flow "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const updated = await updateContentFlow(this.profile.token, {description, flow, id, label})

    this.log(renderUpdatedFlow(updated))

    return updated
  }
}
