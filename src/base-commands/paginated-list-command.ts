import {select} from '@inquirer/prompts'
import {type Command, Flags} from '@oclif/core'

import type {PageInfo} from '../types/extensions.js'

import {BaseCommandWithProfile} from './base-command-with-profile.js'

export type Pagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}

export const DEFAULT_PAGE_SIZE = 20

/**
 * Build the standard cursor-pagination flags (`--first`, `--last`, `--after`,
 * `--before`) for a list command, with descriptions tailored to `noun` (e.g.
 * "extensions", "releases"). Spread the result into a command's `static flags`.
 */
export function paginationFlags(noun: string) {
  return {
    after: Flags.string({description: `Fetch ${noun} after this cursor`}),
    before: Flags.string({description: `Fetch ${noun} before this cursor`}),
    first: Flags.integer({description: `Number of ${noun} to fetch from the start`}),
    last: Flags.integer({description: `Number of ${noun} to fetch from the end`}),
  }
}

/**
 * Base class for commands that list a cursor-paginated Amplience connection.
 * Extends {@link BaseCommandWithProfile} and adds a `paginate` helper that
 * centralises the flag resolution, first-page fetch/render and interactive
 * forward/backward navigation shared by every paginated list command. Pair it
 * with {@link paginationFlags} on the command's `static flags`.
 */
export abstract class PaginatedListCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  /**
   * Resolve the cursor-pagination flags, fetch the first page and render it,
   * then—when running interactively—let the user page forward and backward
   * through the results using the cursors the API returns. Returns the final
   * page, which is also the structured value used for `--json` output.
   */
  protected async paginate<TPage extends {pageInfo: PageInfo}>(config: {
    fetchPage: (pagination: Pagination) => Promise<TPage>
    message: string
    render: (page: TPage) => string
  }): Promise<TPage> {
    const {value: first} = await this.resolveFlagValue<number>('first')
    const {value: last} = await this.resolveFlagValue<number>('last')
    const {value: after} = await this.resolveFlagValue('after')
    const {value: before} = await this.resolveFlagValue('before')

    const hasPaginationFlags = first !== undefined || last !== undefined || after !== undefined || before !== undefined

    let pagination: Pagination = hasPaginationFlags ? {after, before, first, last} : {first: DEFAULT_PAGE_SIZE}

    let page = await this.withProgress('Loading...', () => config.fetchPage(pagination))

    this.log(config.render(page))

    const interactive = !this.jsonEnabled() && !hasPaginationFlags && Boolean(process.stdout.isTTY)

    if (!interactive) {
      return page
    }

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
      const action = await select({choices, message: config.message})

      if (action === 'quit') {
        navigating = false
        break
      }

      pagination =
        action === 'next'
          ? {after: page.pageInfo.endCursor ?? undefined, first: DEFAULT_PAGE_SIZE}
          : {before: page.pageInfo.startCursor ?? undefined, last: DEFAULT_PAGE_SIZE}

      // eslint-disable-next-line no-await-in-loop
      page = await this.withProgress('Loading...', () => config.fetchPage(pagination))

      this.log(config.render(page))
    }

    return page
  }
}
