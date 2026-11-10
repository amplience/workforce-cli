import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../../lib/export.js'
import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../../base-commands/export-base-command.js'
import {formatExport} from '../../../../lib/export.js'
import {fetchExtensionInstancesForExport} from './export.service.js'

export default class ExtensionsInstancesExport extends ExportBaseCommand<typeof ExtensionsInstancesExport> {
  static description =
    'Export all installed extension instances on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions and releases each instance depends on. Write-only env vars are replaced with placeholders — see docs/paradigms/secrets.md.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --format json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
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

  async run(): Promise<ExportedExtensionInstance[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})
    const outdir = this.flags['with-dependencies'] ? await this.resolveDependenciesOutdir() : undefined

    const instances = await this.withProgress('Exporting extension instances...', () =>
      fetchExtensionInstancesForExport(token, hubId),
    )

    this.log(formatExport(instances, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(this.entitySeeds(instances), outdir, format as ExportFormat)
    }

    return instances
  }
}
