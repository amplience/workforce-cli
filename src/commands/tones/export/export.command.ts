import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {fetchAllContentGenerationTones} from '../tones.service.js'

export default class TonesExport extends BaseCommandWithProfile<typeof TonesExport> {
  static deprecationOptions = {
    message: '⚠️ Tones commands are deprecated and will be removed in a future release.',
  }
  static description = 'Export all tones of voice on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> > tones.jsonl`,
    `<%= config.bin %> <%= command.id %> --format json > tones.json`,
  ]
  static flags = {
    format: Flags.string({
      default: 'ndjson',
      description: 'Output format.',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }
  static state = 'deprecated'

  async run(): Promise<Tone[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})

    const tones = await this.withProgress('Exporting tones of voice...', () =>
      fetchAllContentGenerationTones(token, hubId),
    )

    this.log(formatExport(tones, format as ExportFormat))

    return tones
  }
}
