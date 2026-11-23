import type {FlowsPage} from '../../../types/flows.js'

import {PaginatedListCommand, paginationFlags} from '../../../base-commands/paginated-list-command.js'
import {fetchContentFlows} from '../flows.service.js'
import {renderFlows} from './list.presenter.js'

export default class FlowsList extends PaginatedListCommand<typeof FlowsList> {
  static description = 'List content flows on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = paginationFlags('flows')

  async run(): Promise<FlowsPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchContentFlows(token, hubId, pagination),
      message: 'Navigate flows',
      render: (page) => renderFlows(page.flows),
    })
  }
}
