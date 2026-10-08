import {Flags} from '@oclif/core'

import type {EntityRef} from '../../../lib/dependencies/entity-kinds.js'
import type {Flow} from '../../../types/flows.js'

import {dependencyExportFlags, ExportBaseCommand} from '../../../base-commands/export-base-command.js'
import {extractReferences} from '../../../lib/dependencies/extract-references.js'
import {pruneVirtualActions} from '../../../lib/dependencies/prune-virtual-actions.js'
import {type ExportFormat, formatExport} from '../../../lib/export.js'
import {fetchAllContentFlows, fetchContentFlow} from '../flows.service.js'

export default class FlowsExport extends ExportBaseCommand<typeof FlowsExport> {
  static description =
    'Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the entities each flow depends on. See docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
  ]
  static flags = {
    ...dependencyExportFlags,
    'flow-id': Flags.string({
      description: 'Export a flow by ID',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<Flow[]> {
    const {profile} = this
    const {value: format} = await this.resolveFlagValue('output', {required: true})
    const withDependencies = this.flags['with-dependencies']
    const {value: flowId} = await this.resolveFlagValue('flow-id')

    // Resolve and validate the dependencies output directory up front, before any
    // work, so the command fails fast when it is missing or not empty.
    const outdir = withDependencies ? await this.resolveDependenciesOutdir() : undefined

    const fetchedFlows = flowId
      ? [await this.resolveFlowById(profile.token, flowId)]
      : await this.resolveAllFlows(profile.token, profile.hubId)

    // virtualActions embeds full picker metadata for the flow editor UI (e.g. every
    // webhook or extension release on the hub) rather than just what the flow uses.
    const flows = fetchedFlows.map((flow) => ({...flow, flow: pruneVirtualActions(flow.flow)}))

    this.log(formatExport(flows, format as ExportFormat))

    if (outdir !== undefined) {
      await this.exportDependencies(this.flowSeeds(flows), outdir, format as ExportFormat)
    }

    return flows
  }

  /** We need a custom seeds function because the flow property is a JSON string */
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

  private async resolveAllFlows(token: string, hubId: string) {
    return this.withProgress('Fetching flows...', () => fetchAllContentFlows(token, hubId))
  }

  private async resolveFlowById(token: string, id: string) {
    const flow = await this.withProgress('Fetching flow...', () => fetchContentFlow(token, id))

    if (flow === undefined) {
      this.error(`No flow found with id "${id}". Run "workforce flows list" to see available flow IDs.`)
    }

    return flow
  }
}
