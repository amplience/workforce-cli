import {Flags} from '@oclif/core'

import type {Flow} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchContentFlow, toExportedFlow} from '../flows.service.js'
import {renderFlow} from './get.presenter.js'

export default class FlowsGet extends BaseCommandWithProfile<typeof FlowsGet> {
  static description = 'Get a content flow by id on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --json > flow.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the content flow to fetch.'}),
  }

  async run(): Promise<Flow> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    const flow = await this.withProgress('Fetching flow...', () => fetchContentFlow(this.profile.token, id))

    if (flow === undefined) {
      this.error(`No flow found with id "${id}". Run "workforce flows list" to see available flow IDs.`)
    }

    this.log(renderFlow(flow))

    return toExportedFlow(flow)
  }
}
