import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchContentFlow} from '../flows.service.js'
import {disableAndDeleteContentFlow} from './delete.service.js'

export default class FlowsDelete extends BaseCommandWithProfile<typeof FlowsDelete> {
  static description =
    'Delete a content flow on the hub assigned to the default profile. An enabled flow is disabled before it is deleted.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the content flow to delete.'}),
  }

  async run(): Promise<{deleted: boolean; disabled: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    const flow = await this.withProgress('Fetching flow...', () => fetchContentFlow(this.profile.token, id))

    if (flow?.cmsHub?.id !== this.profile.hubId) {
      this.error(`Flow "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const isEnabled = flow.status === 'ENABLED'
    const confirmMessage = isEnabled
      ? `Flow "${id}" is enabled. Disable and delete it?`
      : `Are you sure you want to delete flow "${id}"?`

    const confirmed = await this.confirm(confirmMessage)

    if (!confirmed) {
      return this.abort()
    }

    const {deleted, disabled} = await this.withProgress('Deleting flow...', () =>
      disableAndDeleteContentFlow(this.profile.token, flow),
    )

    this.log(deleted ? `Deleted flow "${id}"` : describeNotDeleted(id, disabled))

    return {deleted, disabled, id}
  }
}

function describeNotDeleted(id: string, disabled: boolean): string {
  return disabled ? `Flow "${id}" was disabled but not deleted` : `Flow "${id}" was not deleted`
}
