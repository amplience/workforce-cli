import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../../lib/export.js'
import type {ExtensionRelease} from '../../../../types/extensions.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../../base-commands/export-base-command.js'
import {formatExport} from '../../../../lib/export.js'
import {listAllExtensions} from '../../extensions.service.js'
import {fetchAllExtensionReleasesForExport} from './export.service.js'

export default class ExtensionsReleasesExport extends ExportBaseCommand<typeof ExtensionsReleasesExport> {
  static description =
    'Export every release of every extension on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions each release belongs to — required to import into a different hub, since releases are matched by (extension, label).'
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

  async run(): Promise<ExtensionRelease[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('format', {required: true})
    const outdir = this.flags['with-dependencies'] ? await this.resolveDependenciesOutdir() : undefined

    const releases = await this.withProgress('Exporting extension releases...', async (update) => {
      const extensions = await listAllExtensions(token, hubId)
      return fetchAllExtensionReleasesForExport(token, extensions, update)
    })

    this.log(formatExport(releases, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(this.entitySeeds(releases), outdir, format as ExportFormat)
    }

    return releases
  }
}
