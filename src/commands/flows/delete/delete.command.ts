import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {deleteContentFlow} from './delete.service.js'

export default class FlowsDelete extends BaseCommandWithProfile<typeof FlowsDelete> {
  static description = 'Delete a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the content flow to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete flow "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting flow...', () => deleteContentFlow(this.profile.token, id))

    this.log(deleted ? `Deleted flow "${id}"` : `Flow "${id}" was not deleted`)

    return {deleted, id}
  }
}
