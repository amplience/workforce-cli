import {Flags} from '@oclif/core'

import type {FlowRun} from '../../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {renderRun} from './get.presenter.js'
import {fetchContentFlowRun} from './get.service.js'

export default class FlowsRunsGet extends BaseCommandWithProfile {
  static description = 'Get a content flow run by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the content flow run to fetch', required: true}),
  }

  async run(): Promise<FlowRun> {
    const {flags} = await this.parse(FlowsRunsGet)

    const profile = await this.getProfileContext()

    const run = await fetchContentFlowRun(profile.token, flags.id)

    if (run === undefined) {
      this.error(`No flow run found with id "${flags.id}"`)
    }

    this.log(renderRun(run))

    return run
  }
}
