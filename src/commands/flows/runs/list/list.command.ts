import type {FlowRunsPage} from '../../../../types/flows.js'

import {PaginatedListCommand, paginationFlags} from '../../../../base-commands/paginated-list-command.js'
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
  ]
  static flags = paginationFlags('runs')

  async run(): Promise<FlowRunsPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchContentFlowRuns(token, hubId, pagination),
      message: 'Navigate flow runs',
      render: (page) => renderRuns(page.runs),
    })
  }
}
