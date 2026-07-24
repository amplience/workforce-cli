import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {CustomTemplate} from '../../../types/custom-templates.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchCustomTemplatesForExport} from './export.service.js'

export default class CustomTemplatesExport extends BaseCommandWithProfile<typeof CustomTemplatesExport> {
  static description = 'Export all hub-specific custom templates on the hub assigned to the default profile'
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

  async run(): Promise<CustomTemplate[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const templates = await this.withProgress('Exporting custom templates...', () =>
      fetchCustomTemplatesForExport(token, hubId),
    )

    this.log(formatExport(templates, format as ExportFormat))

    return templates
  }
}
