import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {deleteContentFlow} from './delete.service.js'

export default class FlowsDelete extends BaseCommandWithProfile {
  static description = 'Delete a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the content flow to delete', required: false}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {flags} = await this.parse(FlowsDelete)

    const profile = await this.getProfileContext()

    let {id} = flags

    if (id === undefined) {
      id = await input({message: 'Id'})
    }

    const deleted = await deleteContentFlow(profile.token, id)

    this.log(deleted ? `Deleted flow "${id}"` : `Flow "${id}" was not deleted`)

    return {deleted, id}
  }
}
