import type {TonesPage} from '../../../types/tones.js'

import {PaginatedListCommand, paginationFlags} from '../../../base-commands/paginated-list-command.js'
import {fetchContentGenerationTones} from '../tones.service.js'
import {renderTones} from './list.presenter.js'

export default class TonesList extends PaginatedListCommand<typeof TonesList> {
  static deprecationOptions = {
    message: '⚠️ Tones commands are deprecated and will be removed in a future release.',
  }
  static description = 'List tones of voice on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = paginationFlags('tones')
  static state = 'deprecated'

  async run(): Promise<TonesPage> {
    const {hubId, token} = this.profile

    return this.paginate({
      fetchPage: (pagination) => fetchContentGenerationTones(token, hubId, pagination),
      message: 'Navigate tones',
      render: (page) => renderTones(page.tones),
    })
  }
}
