import {Flags} from '@oclif/core'

import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {fetchExtensionInstancesForExport} from './export.service.js'

export default class ExtensionsInstancesExport extends BaseCommandWithProfile<typeof ExtensionsInstancesExport> {
  static description = 'Export all installed extension instances on the hub assigned to the default profile'
  static enableJsonFlag = true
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
    }),
  }

  async run(): Promise<ExportedExtensionInstance[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const instances = await this.withProgress('Exporting extension instances...', () =>
      fetchExtensionInstancesForExport(token, hubId),
    )

    const output =
      format === 'json'
        ? JSON.stringify(instances, null, 2)
        : instances.map((instance) => JSON.stringify(instance)).join('\n')

    this.log(output)

    return instances
  }
}
