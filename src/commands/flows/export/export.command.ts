import {Flags} from '@oclif/core'

import type {Flow} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {fetchAllContentFlows} from '../flows.service.js'

export default class FlowsExport extends BaseCommandWithProfile<typeof FlowsExport> {
  static description = 'Export all content flows on the hub assigned to the default profile'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
  ]
  static flags = {
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      options: ['ndjson', 'json'],
      required: false,
    }),
  }

  async run(): Promise<Flow[]> {
    const {flags, profile} = this

    const flows = await fetchAllContentFlows(profile.token, profile.hubId)

    const output =
      flags.output === 'json' ? JSON.stringify(flows, null, 2) : flows.map((flow) => JSON.stringify(flow)).join('\n')

    this.log(output)

    return flows
  }
}
