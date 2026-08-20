import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchAllContentGenerationTones} from '../tones.service.js'

export default class TonesExport extends BaseCommandWithProfile<typeof TonesExport> {
  static description = 'Export all tones of voice on the hub assigned to the default profile'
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

  async run(): Promise<Tone[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const tones = await this.withProgress('Exporting tones of voice...', () =>
      fetchAllContentGenerationTones(token, hubId),
    )

    this.log(formatExport(tones, format as ExportFormat))

    return tones
  }
}
