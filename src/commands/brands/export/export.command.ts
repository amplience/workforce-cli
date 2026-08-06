import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {EntityRef} from '../../../lib/flow-export/entity-kinds.js'
import type {Brand} from '../../../types/brands.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../lib/export.js'
import {prepareOutputDir} from '../../../lib/flow-export/dependency-writer.js'
import {input} from '../../../lib/prompts.js'
import {resolveAndWriteDependencies} from '../../shared/export-dependencies.service.js'
import {fetchBrandsForExport} from './export.service.js'

export default class BrandsExport extends BaseCommandWithProfile<typeof BrandsExport> {
  static description =
    'Export all brands on the hub assigned to the default profile. Pass --with-dependencies to also export the tones of voice each brand references.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
  ]
  static flags = {
    'dependencies-outdir': Flags.string({
      description: 'Directory to write brand dependencies to (required with --with-dependencies)',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      options: ['ndjson', 'json'],
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also export the tones of voice each brand references, into --dependencies-outdir',
    }),
  }

  async run(): Promise<Brand[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})
    const withDependencies = this.flags['with-dependencies']

    const outdir = withDependencies ? await this.resolveDependenciesOutdir() : undefined

    const brands = await this.withProgress('Exporting brands...', () => fetchBrandsForExport(token, hubId))

    this.log(formatExport(brands, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(brands, outdir, format as ExportFormat)
    }

    return brands
  }

  /** Resolve and write the tones referenced by the exported brands. */
  private async exportDependencies(brands: Brand[], outdir: string, format: ExportFormat): Promise<void> {
    const seen = new Set<string>()
    const seeds: EntityRef[] = []
    for (const brand of brands) {
      const toneId = brand.tone?.id
      if (toneId !== undefined && !seen.has(toneId)) {
        seen.add(toneId)
        seeds.push({id: toneId, kind: 'tone'})
      }
    }

    const {missing, total} = await this.withProgress('Resolving dependencies...', () =>
      resolveAndWriteDependencies({format, hubId: this.profile.hubId, outdir, seeds, token: this.profile.token}),
    )

    for (const ref of missing) {
      this.warn(`Skipped ${ref.kind} dependency "${ref.id}" because it could not be found.`)
    }

    this.logToStderr(`Wrote ${total} ${total === 1 ? 'dependency' : 'dependencies'} to ${outdir}`)
  }

  /** Resolve the required `--dependencies-outdir`, prompting in a TTY or erroring otherwise. */
  private async resolveDependenciesOutdir(): Promise<string> {
    let outdir = this.flags['dependencies-outdir']

    if (outdir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-outdir flag is required when using --with-dependencies')
      }

      outdir = await input({message: 'Directory to write dependencies to'})
    }

    try {
      await prepareOutputDir(outdir)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : 'Could not prepare the dependencies output directory')
    }

    return outdir
  }
}
