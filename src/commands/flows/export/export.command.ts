import {Command, Flags} from '@oclif/core'

import type {Flow} from '../../../types/flows.js'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {fetchAllContentFlows} from './export.service.js'

export default class FlowsExport extends Command {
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
    const {flags} = await this.parse(FlowsExport)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.hubId === undefined) {
      this.error('No hub is assigned to the default profile. Assign one with "workforce profiles set-hub".')
    }

    const {hubId, token} = profile

    const flows = await fetchAllContentFlows(token, hubId)

    const output =
      flags.output === 'json' ? JSON.stringify(flows, null, 2) : flows.map((flow) => JSON.stringify(flow)).join('\n')

    this.log(output)

    return flows
  }
}
