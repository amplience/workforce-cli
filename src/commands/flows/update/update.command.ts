import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {renderUpdatedFlow} from './update.presenter.js'
import {updateContentFlow, UpdatedFlow} from './update.service.js'

export default class FlowsUpdate extends BaseCommandWithProfile<typeof FlowsUpdate> {
  static description = 'Update a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --file ./flow.json`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The new description of the content flow', required: false}),
    file: Flags.string({
      char: 'F',
      description: 'Path to a JSON file containing the flow data to update, instead of passing the other flags',
      exclusive: ['id', 'label', 'description', 'flow'],
      required: false,
    }),
    flow: Flags.string({char: 'f', description: 'The new flow JSON', required: false}),
    id: Flags.string({char: 'i', description: 'The id of the content flow to update', required: false}),
    label: Flags.string({char: 'l', description: 'The new label of the content flow', required: false}),
  }

  async run(): Promise<UpdatedFlow> {
    let {description, flow, id, label} = this.flags

    if (this.flags.file === undefined) {
      if (id === undefined) {
        id = await input({message: 'Id'})
      }

      // When none of the optional fields are supplied as flags, prompt for them
      // interactively so the user can enter the new values.
      if (label === undefined && description === undefined && flow === undefined) {
        label = await input({message: 'Label'})
        description = await input({message: 'Description'})
        flow = await input({message: 'Flow (escaped JSON)'})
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
      // A single exported flow file provides every property to update.
      let fileContents: string
      try {
        fileContents = await readFile(this.flags.file, 'utf8')
      } catch {
        return this.error(`Could not read flow file at "${this.flags.file}"`)
      }

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(fileContents)
      } catch {
        return this.error(`Flow file at "${this.flags.file}" is not valid JSON`)
      }

      const fileData = parsedFile as UpdatedFlow

      if (
        typeof fileData?.id !== 'string' ||
        typeof fileData?.label !== 'string' ||
        typeof fileData?.description !== 'string' ||
        typeof fileData?.flow !== 'string'
      ) {
        return this.error(
          `Flow file at "${this.flags.file}" must contain "id", "label", "description" and "flow" string properties`,
        )
      }

      id = fileData.id
      label = fileData.label
      description = fileData.description
      flow = fileData.flow
    }

    const updated = await updateContentFlow(this.profile.token, {description, flow, id, label})

    this.log(renderUpdatedFlow(updated))

    return updated
  }
}
