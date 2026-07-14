import {input, select} from '@inquirer/prompts'
import {Flags} from '@oclif/core'

import type {ExtensionReleasesPage, ExtensionReleasesPagination} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {fetchExtensionReleases} from '../releases.service.js'
import {renderExtensionReleases} from './list.presenter.js'

const DEFAULT_PAGE_SIZE = 20

export default class ExtensionsReleasesList extends BaseCommandWithProfile<typeof ExtensionsReleasesList> {
  static description = 'List releases for an extension on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI= --first 10`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI= --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI= --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = {
    after: Flags.string({description: 'Fetch releases after this cursor'}),
    before: Flags.string({description: 'Fetch releases before this cursor'}),
    'extension-id': Flags.string({char: 'e', description: 'The id of the extension to list releases for'}),
    first: Flags.integer({description: 'Number of releases to fetch from the start'}),
    last: Flags.integer({description: 'Number of releases to fetch from the end'}),
  }

  async run(): Promise<ExtensionReleasesPage> {
    const {token} = this.profile

    const {value: extensionId} = await this.resolveFlagValue('extension-id', {
      prompt: () => input({message: 'Extension id'}),
      required: true,
    })

    const {value: first} = await this.resolveFlagValue<number>('first')
    const {value: last} = await this.resolveFlagValue<number>('last')
    const {value: after} = await this.resolveFlagValue('after')
    const {value: before} = await this.resolveFlagValue('before')

    const hasPaginationFlags = first !== undefined || last !== undefined || after !== undefined || before !== undefined

    // Interactive paging is only used when the user did not request a specific
    // page via flags, JSON output is not requested, and we have an interactive
    // terminal to prompt on.
    const interactive = !this.jsonEnabled() && !hasPaginationFlags && Boolean(process.stdout.isTTY)

    let pagination: ExtensionReleasesPagination = hasPaginationFlags
      ? {after, before, first, last}
      : {first: DEFAULT_PAGE_SIZE}

    let page = await fetchExtensionReleases(token, extensionId, pagination)

    this.log(renderExtensionReleases(page.releases))

    if (!interactive) {
      return page
    }

    // Drive forward/backward navigation using the cursors the API returns.
    let navigating = true
    while (navigating) {
      const choices: Array<{name: string; value: 'next' | 'previous' | 'quit'}> = []

      if (page.pageInfo.hasNextPage) {
        choices.push({name: 'Next page', value: 'next'})
      }

      if (page.pageInfo.hasPreviousPage) {
        choices.push({name: 'Previous page', value: 'previous'})
      }

      choices.push({name: 'Quit', value: 'quit'})

      // eslint-disable-next-line no-await-in-loop
      const action = await select({choices, message: 'Navigate releases'})

      if (action === 'quit') {
        navigating = false
        break
      }

      pagination =
        action === 'next'
          ? {after: page.pageInfo.endCursor ?? undefined, first: DEFAULT_PAGE_SIZE}
          : {before: page.pageInfo.startCursor ?? undefined, last: DEFAULT_PAGE_SIZE}

      // eslint-disable-next-line no-await-in-loop
      page = await fetchExtensionReleases(token, extensionId, pagination)

      this.log(renderExtensionReleases(page.releases))
    }

    return page
  }
}
