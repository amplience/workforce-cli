import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Audience} from '../../../types/audiences.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchAudiencesForExport} from './export.service.js'

export default class AudiencesExport extends BaseCommandWithProfile<typeof AudiencesExport> {
  static description = 'Export all audiences on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --format json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --format json > export.json`,
  ]
  static flags = {
    format: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<Audience[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})

    const audiences = await this.withProgress('Exporting audiences...', () => fetchAudiencesForExport(token, hubId))

    this.log(formatExport(audiences, format as ExportFormat))

    return audiences
  }
}
