import type {FlowRunsPage} from '../../../../types/flows.js'

import {PaginatedListCommand, paginationFlags} from '../../../../base-commands/paginated-list-command.js'
import {createStatusFlag, createStatusPrompt, flowIdFlag, parseStatuses} from '../run-filters.service.js'
import {renderRuns} from './list.presenter.js'
import {fetchContentFlowRuns} from './list.service.js'

export default class FlowsRunsList extends PaginatedListCommand<typeof FlowsRunsList> {
  static description = 'List runs for content flows on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --status FAILED,ABORTED`,
    `<%= config.bin %> <%= command.id %> --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= --status FAILED`,
  ]
  static flags = {
    ...paginationFlags('runs'),
    'flow-id': flowIdFlag,
    status: createStatusFlag({prompts: true}),
  }

  async run(): Promise<FlowRunsPage> {
    const {hubId, token} = this.profile
    // Cursors are tied to the filter they were issued for, so don't prompt for a different one.
    const {after, before, first, last} = this.flags
    const hasPaginationFlags = [after, before, first, last].some((value) => value !== undefined)
    const {value: status} = await this.resolveFlagValue('status', {
      prompt: createStatusPrompt(this.jsonEnabled() || hasPaginationFlags),
    })
    const filter = {flowId: this.flags['flow-id'], statuses: parseStatuses(status)}

    return this.paginate({
      fetchPage: (pagination) => fetchContentFlowRuns(token, hubId, pagination, filter),
      message: 'Navigate flow runs',
      render: (page) => renderRuns(page.runs),
    })
  }
}
