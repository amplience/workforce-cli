import {Flags} from '@oclif/core'

import type {EntityRef} from '../../../lib/dependencies/entity-kinds.js'
import type {ExportFormat} from '../../../lib/export.js'
import type {Flow} from '../../../types/flows.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../base-commands/export-base-command.js'
import {extractReferences} from '../../../lib/dependencies/extract-references.js'
import {fetchAllContentFlows} from '../flows.service.js'

export default class FlowsExport extends ExportBaseCommand<typeof FlowsExport> {
  static description =
    'Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the entities each flow depends on.'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
  ]
  static flags = {
    ...dependencyExportFlags,
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<Flow[]> {
    const {profile} = this
    const {value: format} = await this.resolveFlagValue('output', {required: true})
    const withDependencies = this.flags['with-dependencies']

    // Resolve and validate the dependencies output directory up front, before any
    // work, so the command fails fast when it is missing or not empty.
    const outdir = withDependencies ? await this.resolveDependenciesOutdir() : undefined

    const flows = await this.withProgress('Fetching flows...', () => fetchAllContentFlows(profile.token, profile.hubId))

    const output =
      format === 'json' ? JSON.stringify(flows, null, 2) : flows.map((flow) => JSON.stringify(flow)).join('\n')

    this.log(output)

    if (outdir !== undefined) {
      await this.exportDependencies(this.flowSeeds(flows), outdir, format as ExportFormat)
    }

    return flows
  }

  /** The de-duplicated dependency references from each flow's `flow` definition. */
  private flowSeeds(flows: Flow[]): EntityRef[] {
    const seen = new Set<string>()
    const seeds: EntityRef[] = []
    for (const flow of flows) {
      let refs: EntityRef[]
      try {
        refs = extractReferences(flow.flow)
      } catch {
        return this.error(`Could not parse the flow definition for "${flow.label || flow.id}"`)
      }

      for (const ref of refs) {
        if (!seen.has(ref.id)) {
          seen.add(ref.id)
          seeds.push(ref)
        }
      }
    }

    return seeds
  }
}
