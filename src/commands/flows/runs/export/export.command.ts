import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../../lib/export.js'
import type {FlowRun} from '../../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {formatExport} from '../../../../lib/export.js'
import {createStatusPrompt, flowIdFlag, parseStatuses, statusFlag} from '../run-filters.service.js'
import {fetchAllFlowRuns} from './export.service.js'

export default class FlowsRunsExport extends BaseCommandWithProfile<typeof FlowsRunsExport> {
  static description = 'Export all content flow runs on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --output json`,
    `<%= config.bin %> <%= command.id %> > export.jsonl`,
    `<%= config.bin %> <%= command.id %> --output json > export.json`,
    `<%= config.bin %> <%= command.id %> --status FAILED,ABORTED`,
    `<%= config.bin %> <%= command.id %> --flow-id Q29udGVudEZsb3c6YWJjMTIz --status FAILED`,
  ]
  static flags = {
    'flow-id': flowIdFlag,
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format',
      exclusive: ['json'],
      options: ['ndjson', 'json'],
    }),
    status: statusFlag,
  }

  async run(): Promise<FlowRun[]> {
    const {hubId, token} = this.profile
    const {value: format} = await this.resolveFlagValue('output', {required: true})

    const {value: status} = await this.resolveFlagValue('status', {prompt: createStatusPrompt(this.jsonEnabled())})
    const filter = {flowId: this.flags['flow-id'], statuses: parseStatuses(status)}

    const runs = await this.withProgress('Exporting flow runs...', () => fetchAllFlowRuns(token, hubId, filter))

    this.log(formatExport(runs, format as ExportFormat))

    return runs
  }
}
