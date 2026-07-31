import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Brand} from '../../../types/brands.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchBrandsForExport} from './export.service.js'

export default class BrandsExport extends BaseCommandWithProfile<typeof BrandsExport> {
  static description = 'Export all brands on the hub assigned to the default profile'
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

  async run(): Promise<Brand[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const brands = await this.withProgress('Exporting brands...', () => fetchBrandsForExport(token, hubId))

    this.log(formatExport(brands, format as ExportFormat))

    return brands
  }
}
