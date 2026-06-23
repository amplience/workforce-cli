import {input} from '@inquirer/prompts'
import {Command, Flags} from '@oclif/core'

import type {Flow} from '../../../types/flows.js'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {renderFlow} from './get.presenter.js'
import {fetchContentFlow} from './get.service.js'

export default class FlowsGet extends Command {
  static description = 'Get a content flow by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the content flow to fetch', required: false}),
  }

  async run(): Promise<Flow> {
    const {flags} = await this.parse(FlowsGet)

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

    const flow = await fetchContentFlow(profile.token, id)

    if (flow === undefined) {
      this.error(`No flow found with id "${id}"`)
    }

    this.log(renderFlow(flow))

    return flow
  }
}
