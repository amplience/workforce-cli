import type {WebhookListenersPage} from '../../../types/webhooks.js'

import {PaginatedListCommand, paginationFlags} from '../../../base-commands/paginated-list-command.js'
import {fetchWebhookListeners} from '../webhooks.service.js'
import {renderWebhookListeners} from './list.presenter.js'

export default class WebhooksList extends PaginatedListCommand<typeof WebhooksList> {
  static description = 'List webhooks on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = paginationFlags('webhooks')

  async run(): Promise<WebhookListenersPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchWebhookListeners(token, hubId, pagination),
      message: 'Navigate webhooks',
      render: (page) => renderWebhookListeners(page.webhookListeners),
    })
  }
}
