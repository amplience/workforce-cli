import type {ExtensionsPage} from '../../../types/extensions.js'

import {PaginatedListCommand, paginationFlags} from '../../../base-commands/paginated-list-command.js'
import {fetchExtensions} from '../extensions.service.js'
import {renderExtensions} from './list.presenter.js'

export default class ExtensionsList extends PaginatedListCommand<typeof ExtensionsList> {
  static description = 'List extensions on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = paginationFlags('extensions')

  async run(): Promise<ExtensionsPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchExtensions(token, hubId, pagination),
      message: 'Navigate extensions',
      render: (page) => renderExtensions(page.extensions),
    })
  }
}
