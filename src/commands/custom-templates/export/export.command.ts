import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {CustomTemplate} from '../../../types/custom-templates.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../base-commands/export-base-command.js'
import {formatExport} from '../../../lib/export.js'
import {fetchCustomTemplatesForExport} from './export.service.js'

export default class CustomTemplatesExport extends ExportBaseCommand<typeof CustomTemplatesExport> {
  static description =
    'Export all hub-specific custom templates on the hub assigned to the default profile. Pass --with-dependencies to also export the AI models each template depends on. See docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
  ]
  static flags = {
    ...dependencyExportFlags,
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<CustomTemplate[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})
    const outdir = this.flags['with-dependencies'] ? await this.resolveDependenciesOutdir() : undefined

    const templates = await this.withProgress('Exporting custom templates...', () =>
      fetchCustomTemplatesForExport(token, hubId),
    )

    this.log(formatExport(templates, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(this.entitySeeds(templates), outdir, format as ExportFormat)
    }

    return templates
  }
}
