import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'
import type {EntityRef} from '../../../lib/flow-export/entity-kinds.js'
import type {Flow} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {prepareOutputDir, writeDependencies} from '../../../lib/flow-export/dependency-writer.js'
import {extractReferences} from '../../../lib/flow-export/extract-references.js'
import {resolveDependencies} from '../../../lib/flow-export/resolve-dependencies.js'
import {input} from '../../../lib/prompts.js'
import {fetchAllContentFlows, fetchContentFlow} from '../flows.service.js'
import {createResolvers} from './dependencies.service.js'

export default class FlowsExport extends BaseCommandWithProfile<typeof FlowsExport> {
  static description =
    'Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the entities each flow depends on.'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
    `<%= config.bin %> <%= command.id %> --with-dependencies --dependencies-outdir ./deps > export.jsonl`,
  ]
  static flags = {
    'dependencies-outdir': Flags.string({
      description: 'Directory to write flow dependencies to (required with --with-dependencies)',
    }),
    'flow-id': Flags.string({
      description: 'Export a flow by ID',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      options: ['ndjson', 'json'],
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also export the entities each flow depends on, into --dependencies-outdir',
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

    const flows = flowId
      ? [await this.resolveFlowById(profile.token, flowId)]
      : await this.resolveAllFlows(profile.token, profile.hubId)

    const output =
      format === 'json' ? JSON.stringify(flows, null, 2) : flows.map((flow) => JSON.stringify(flow)).join('\n')

    this.log(output)

    if (outdir !== undefined) {
      await this.exportDependencies(flows, outdir, format as ExportFormat)
    }

    return flows
  }

  /**
   * Extract, resolve and write the dependency-tree closure for the exported
   * flows. Dependencies that cannot be found are skipped with a warning so the
   * export still succeeds with the dependencies that do resolve.
   */
  private async exportDependencies(flows: Flow[], outdir: string, format: ExportFormat): Promise<void> {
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

    const resolvers = createResolvers(this.profile.token, this.profile.hubId)

    const {collection, missing} = await this.withProgress('Resolving dependencies...', (update) =>
      resolveDependencies(seeds, resolvers, (resolved, queued) =>
        update(`Resolving dependencies... ${resolved} resolved, ${queued} queued`),
      ),
    )

    for (const ref of missing) {
      this.warn(`Skipped ${ref.kind} dependency "${ref.id}" because it could not be found.`)
    }

    const written = await writeDependencies(outdir, collection, format)
    const total = written.reduce((sum, file) => sum + file.count, 0)

    this.logToStderr(`Wrote ${total} ${total === 1 ? 'dependency' : 'dependencies'} to ${outdir}`)
  }

  private async resolveAllFlows(token: string, hubId: string) {
    return this.withProgress('Fetching flows...', () => fetchAllContentFlows(token, hubId))
  }

  /**
   * Resolve the required `--dependencies-outdir` value: prompt for it in an
   * interactive terminal, or error when running non-interactively. The chosen
   * directory is prepared (created if missing, required empty otherwise).
   */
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

  private async resolveFlowById(token: string, id: string) {
    const flow = await this.withProgress('Fetching flow...', () => fetchContentFlow(token, id))

    if (flow === undefined) {
      this.error(`No flow found with id "${id}". Run "workforce flows list" to see available flow IDs.`)
    }

    return flow
  }
}
