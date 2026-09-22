import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Extension} from '../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {listAllExtensions} from '../extensions.service.js'

export default class ExtensionsExport extends BaseCommandWithProfile<typeof ExtensionsExport> {
  static description = 'Export all extensions on the hub assigned to the default profile'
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
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<Extension[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const extensions = await this.withProgress('Exporting extensions...', () => listAllExtensions(token, hubId))

    this.log(formatExport(extensions, format as ExportFormat))

    return extensions
  }
}
