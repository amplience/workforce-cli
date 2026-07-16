import {Flags} from '@oclif/core'

import type {FlowRunsPagination, FlowsPage} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {select} from '../../../lib/prompts.js'
import {fetchContentFlows} from '../flows.service.js'
import {renderFlows} from './list.presenter.js'

const DEFAULT_PAGE_SIZE = 20

export default class FlowsList extends BaseCommandWithProfile<typeof FlowsList> {
  static description = 'List content flows on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = {
    after: Flags.string({description: 'Fetch flows after this cursor'}),
    before: Flags.string({description: 'Fetch flows before this cursor'}),
    first: Flags.integer({description: 'Number of flows to fetch from the start'}),
    last: Flags.integer({description: 'Number of flows to fetch from the end'}),
  }

  async run(): Promise<FlowsPage> {
    const {hubId, token} = this.profile

    const {value: first} = await this.resolveFlagValue<number>('first')
    const {value: last} = await this.resolveFlagValue<number>('last')
    const {value: after} = await this.resolveFlagValue('after')
    const {value: before} = await this.resolveFlagValue('before')

    const hasPaginationFlags = first !== undefined || last !== undefined || after !== undefined || before !== undefined

    // Interactive paging is only used when the user did not request a specific
    // page via flags, JSON output is not requested, and we have an interactive
    // terminal to prompt on.
    const interactive = !this.jsonEnabled() && !hasPaginationFlags && Boolean(process.stdout.isTTY)

    let pagination: FlowRunsPagination = hasPaginationFlags ? {after, before, first, last} : {first: DEFAULT_PAGE_SIZE}

    let page = await fetchContentFlows(token, hubId, pagination)

    this.log(renderFlows(page.flows))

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
      const action = await select({choices, message: 'Navigate flows'})

      if (action === 'quit') {
        navigating = false
        break
      }

      pagination =
        action === 'next'
          ? {after: page.pageInfo.endCursor ?? undefined, first: DEFAULT_PAGE_SIZE}
          : {before: page.pageInfo.startCursor ?? undefined, last: DEFAULT_PAGE_SIZE}

      // eslint-disable-next-line no-await-in-loop
      page = await fetchContentFlows(token, hubId, pagination)

      this.log(renderFlows(page.flows))
    }

    return page
  }
}
