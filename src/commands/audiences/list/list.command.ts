import type {AudiencesPage} from '../../../types/audiences.js'

import {PaginatedListCommand, paginationFlags} from '../../../base-commands/paginated-list-command.js'
import {fetchAudiences} from '../audiences.service.js'
import {renderAudiences} from './list.presenter.js'

export default class AudiencesList extends PaginatedListCommand<typeof AudiencesList> {
  static deprecationOptions = {
    message: '⚠️ Audiences commands are deprecated and will be removed in a future release.',
  }
  static description = 'List audiences on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = paginationFlags('audiences')
  static state = 'deprecated'

  async run(): Promise<AudiencesPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchAudiences(token, hubId, pagination),
      message: 'Navigate audiences',
      render: (page) => renderAudiences(page.audiences),
    })
  }
}
