import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {FlowNotFoundError, FlowStatusNotSetError, setFlowStatus, type SetStatusResult} from '../set-status.service.js'

export default class FlowsEnable extends BaseCommandWithProfile<typeof FlowsEnable> {
  static description = 'Enable a content flow for the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({description: 'The id of the content flow to enable'}),
  }

  async run(): Promise<SetStatusResult> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to enable flow "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    let result: SetStatusResult
    try {
      result = await this.withProgress('Enabling flow...', () => setFlowStatus(this.profile.token, this.profile.hubId, id, 'ENABLED'))
    } catch (error) {
      if (error instanceof FlowNotFoundError || error instanceof FlowStatusNotSetError) {
        this.error(error.message)
      }

      throw error
    }

    this.log(result.changed ? `Enabled flow "${id}"` : `Flow "${id}" is already enabled`)

    return result
  }
}
