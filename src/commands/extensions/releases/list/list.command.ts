import {Flags} from '@oclif/core'

import type {ExtensionReleasesPage} from '../../../../types/extensions.js'

import {PaginatedListCommand, paginationFlags} from '../../../../base-commands/paginated-list-command.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtensionReleases} from '../releases.service.js'
import {renderExtensionReleases} from './list.presenter.js'

export default class ExtensionsReleasesList extends PaginatedListCommand<typeof ExtensionsReleasesList> {
  static description = 'List releases for an extension on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --first 10`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = {
    ...paginationFlags('releases'),
    'extension-id': Flags.string({description: 'The id of the extension to list releases for.'}),
  }

  async run(): Promise<ExtensionReleasesPage> {
    const {token} = this.profile

    const {value: extensionId} = await this.resolveFlagValue('extension-id', {
      prompt: () => input({message: 'Extension id'}),
      required: true,
    })

    return this.paginate({
      fetchPage: (pagination) => fetchExtensionReleases(token, extensionId, pagination),
      message: 'Navigate releases',
      render: (page) => renderExtensionReleases(page.releases),
    })
  }
}
