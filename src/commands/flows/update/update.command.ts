import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {renderUpdatedFlow} from './update.presenter.js'
import {updateContentFlow, UpdatedFlow} from './update.service.js'

export default class FlowsUpdate extends BaseCommandWithProfile {
  static description = 'Update a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The new description of the content flow', required: false}),
    flow: Flags.string({char: 'f', description: 'The new flow JSON', required: false}),
    id: Flags.string({char: 'i', description: 'The id of the content flow to update', required: false}),
    label: Flags.string({char: 'l', description: 'The new label of the content flow', required: false}),
  }

  async run(): Promise<UpdatedFlow> {
    const {flags} = await this.parse(FlowsUpdate)

    const profile = await this.getProfileContext()

    let {description, flow, id, label} = flags

    if (id === undefined) {
      id = await input({message: 'Id'})
    }

    // When none of the optional fields are supplied as flags, prompt for them
    // interactively so the user can enter the new values.
    if (label === undefined && description === undefined && flow === undefined) {
      label = await input({message: 'Label'})
      description = await input({message: 'Description'})
      flow = await input({message: 'Flow (JSON)'})
    }

    const updated = await updateContentFlow(profile.token, {description, flow, id, label})

    this.log(renderUpdatedFlow(updated))

    return updated
  }
}
