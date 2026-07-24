import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../../lib/export.js'
import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../../lib/export.js'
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

    this.log(formatExport(instances, format as ExportFormat))

    return instances
  }
}
