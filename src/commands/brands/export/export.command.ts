import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {Brand} from '../../../types/brands.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../base-commands/export-base-command.js'
import {formatExport} from '../../../lib/export.js'
import {fetchBrandsForExport} from './export.service.js'

export default class BrandsExport extends ExportBaseCommand<typeof BrandsExport> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description =
    'Export all brands on the hub assigned to the default profile. Pass --with-dependencies to also export the tones of voice each brand depends on. See docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> > brands.jsonl`,
    `<%= config.bin %> <%= command.id %> --format json > brands.json`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > brands.jsonl`,
  ]
  static flags = {
    ...dependencyExportFlags,
    format: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }
  static state = 'deprecated'

  async run(): Promise<Brand[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})
    const outdir = this.flags['with-dependencies'] ? await this.resolveDependenciesOutdir() : undefined

    const brands = await this.withProgress('Exporting brands...', () => fetchBrandsForExport(token, hubId))

    this.log(formatExport(brands, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(this.entitySeeds(brands), outdir, format as ExportFormat)
    }

    return brands
  }
}
