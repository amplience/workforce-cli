import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {FlowNotFoundError, FlowStatusNotSetError, setFlowStatus, type SetStatusResult} from '../set-status.service.js'

export default class FlowsDisable extends BaseCommandWithProfile<typeof FlowsDisable> {
  static description = 'Disable a content flow for the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({description: 'The id of the content flow to disable'}),
  }

  async run(): Promise<SetStatusResult> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    let result: SetStatusResult
    try {
      result = await this.withProgress('Disabling flow...', () => setFlowStatus(this.profile.token, id, 'DISABLED'))
    } catch (error) {
      if (error instanceof FlowNotFoundError || error instanceof FlowStatusNotSetError) {
        this.error(error.message)
      }

      throw error
    }

    this.log(result.changed ? `Disabled flow "${id}"` : `Flow "${id}" is already disabled`)

    return result
  }
}
