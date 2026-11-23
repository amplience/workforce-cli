import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchContentFlow} from '../flows.service.js'
import {setFlowStatus, type SetStatusResult} from '../set-status.service.js'

export default class FlowsEnable extends BaseCommandWithProfile<typeof FlowsEnable> {
  static description = 'Enable a content flow on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the content flow to enable.'}),
  }

  async run(): Promise<SetStatusResult> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    const flow = await this.withProgress('Fetching flow...', () => fetchContentFlow(this.profile.token, id))

    if (flow?.cmsHub?.id !== this.profile.hubId) {
      this.error(`Flow "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to enable flow "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const result = await this.withProgress('Enabling flow...', () => setFlowStatus(this.profile.token, id, 'ENABLED'))

    this.log(`Enabled flow "${id}"`)

    return result
  }
}
