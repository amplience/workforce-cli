import {Flags} from '@oclif/core'

import type {WrittenFile} from '../../../lib/dependencies/dependency-writer.js'
import type {ExportFormat} from '../../../lib/export.js'
import type {Flow} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {writeDependencies} from '../../../lib/dependencies/dependency-writer.js'
import {pruneVirtualActions} from '../../../lib/dependencies/prune-virtual-actions.js'
import {fetchEntireHub} from '../../shared/dependencies.service.js'

/** The machine-readable result of a full-hub export. */
export type HubExportSummary = {
  files: WrittenFile[]
  outdir: string
  total: number
}

export default class HubsExport extends BaseCommandWithProfile<typeof HubsExport> {
  static description =
    'Export every entity on the hub assigned to the default profile into a directory, one file per entity type. The layout matches the export commands, so the result can be re-imported (e.g. with "flows import --with-dependencies"). See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --outdir ./hub-backup`,
    `<%= config.bin %> <%= command.id %> --outdir ./hub-backup --output json`,
    `<%= config.bin %> <%= command.id %> --outdir ./hub-backup --json`,
  ]
  static flags = {
    outdir: Flags.string({
      description: 'Directory to write the export to (must be empty or not yet exist)',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format for each file',
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<HubExportSummary> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    // Resolve and validate the output directory up front so the command fails
    // fast when it is missing or not empty, before any fetching.
    const outdir = await this.resolveEmptyDirectory({
      flagName: 'outdir',
      missingError: 'The --outdir flag is required',
      prepareError: 'Could not prepare the output directory',
      promptMessage: 'Directory to write the export to',
    })

    const collection = await this.withProgress('Exporting hub...', (update) => fetchEntireHub(token, hubId, update))

    // Matches `flows export`: virtualActions is hub-wide editor metadata, not what the flow uses.
    const flows = collection.get('flow') ?? new Map<string, unknown>()
    for (const [id, flow] of flows) {
      const {flow: definition, ...rest} = flow as Flow
      flows.set(id, {...rest, flow: pruneVirtualActions(definition)})
    }

    const files = await writeDependencies(outdir, collection, format as ExportFormat)
    const total = files.reduce((sum, file) => sum + file.count, 0)

    this.logToStderr(
      `Wrote ${total} ${total === 1 ? 'entity' : 'entities'} across ${files.length} ${files.length === 1 ? 'file' : 'files'} to ${outdir}`,
    )

    return {files, outdir, total}
  }
}
