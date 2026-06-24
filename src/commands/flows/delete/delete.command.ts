import {input} from '@inquirer/prompts'
import {Command, Flags} from '@oclif/core'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {deleteContentFlow} from './delete.service.js'

export default class FlowsDelete extends Command {
  static description = 'Delete a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the content flow to delete', required: false}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {flags} = await this.parse(FlowsDelete)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    let {id} = flags

    if (id === undefined) {
      id = await input({message: 'Id'})
    }

    const deleted = await deleteContentFlow(profile.token, id)

    this.log(deleted ? `Deleted flow "${id}"` : `Flow "${id}" was not deleted`)

    return {deleted, id}
  }
}
