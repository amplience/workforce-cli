import {Flags} from '@oclif/core'

import type {FlowRun} from '../../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {renderRun} from './get.presenter.js'
import {fetchContentFlowRun} from './get.service.js'

export default class FlowsRunsGet extends BaseCommandWithProfile<typeof FlowsRunsGet> {
  static description = 'Get a content flow run by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY= --json > run.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the content flow run to fetch'}),
  }

  async run(): Promise<FlowRun> {
    const {value: id} = await this.resolveFlagValue('id', {required: true})

    const run = await this.withProgress('Fetching flow run...', () => fetchContentFlowRun(this.profile.token, id))

    if (run === undefined) {
      this.error(`No flow run found with id "${id}". Run "workforce flows runs list" to see available run IDs.`)
    }

    this.log(renderRun(run))

    return run
  }
}
