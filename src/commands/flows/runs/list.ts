import {select} from '@inquirer/prompts'
import {Command, Flags} from '@oclif/core'
import createTable from 'tty-table'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {fetchContentFlowRuns, type FlowRun, type FlowRunsPage, type FlowRunsPagination} from '../../../lib/flows.js'

const DEFAULT_PAGE_SIZE = 20

function renderRuns(runs: FlowRun[]): string {
  const table = createTable(
    [
      {align: 'left', value: 'ID', width: 28},
      {align: 'left', value: 'Label', width: 24},
      {align: 'left', value: 'Status', width: 16},
      {align: 'left', value: 'Created', width: 26},
      {align: 'left', value: 'Updated', width: 26},
      {align: 'left', value: 'Tags', width: 20},
    ],
    runs.map((run) => [
      {align: 'left', value: run.id},
      {align: 'left', value: run.label ?? ''},
      {align: 'left', value: run.status ?? ''},
      {align: 'left', value: run.createdDate ?? ''},
      {align: 'left', value: run.updatedDate ?? ''},
      {align: 'left', value: (run.tags ?? []).join(', ')},
    ]),
  )

  return table.render()
}

export default class FlowsRunsList extends Command {
  static description = 'List runs for content flows on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --first 10`,
    `<%= config.bin %> <%= command.id %> --first 10 --after Y3Vyc29yOjEw`,
    `<%= config.bin %> <%= command.id %> --last 10 --before Y3Vyc29yOjEw`,
  ]
  static flags = {
    after: Flags.string({description: 'Fetch runs after this cursor', required: false}),
    before: Flags.string({description: 'Fetch runs before this cursor', required: false}),
    first: Flags.integer({description: 'Number of runs to fetch from the start', required: false}),
    last: Flags.integer({description: 'Number of runs to fetch from the end', required: false}),
  }

  async run(): Promise<FlowRunsPage> {
    const {flags} = await this.parse(FlowsRunsList)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.hubId === undefined) {
      this.error('No hub is assigned to the default profile. Assign one with "workforce profiles set-hub".')
    }

    const {hubId, token} = profile

    const hasPaginationFlags =
      flags.first !== undefined || flags.last !== undefined || flags.after !== undefined || flags.before !== undefined

    // Interactive paging is only used when the user did not request a specific
    // page via flags, JSON output is not requested, and we have an interactive
    // terminal to prompt on.
    const interactive = !this.jsonEnabled() && !hasPaginationFlags && Boolean(process.stdout.isTTY)

    let pagination: FlowRunsPagination = hasPaginationFlags
      ? {after: flags.after, before: flags.before, first: flags.first, last: flags.last}
      : {first: DEFAULT_PAGE_SIZE}

    let page = await fetchContentFlowRuns(token, hubId, pagination)

    this.renderPage(page)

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
      const action = await select({choices, message: 'Navigate flow runs'})

      if (action === 'quit') {
        navigating = false
        break
      }

      pagination =
        action === 'next'
          ? {after: page.pageInfo.endCursor ?? undefined, first: DEFAULT_PAGE_SIZE}
          : {before: page.pageInfo.startCursor ?? undefined, last: DEFAULT_PAGE_SIZE}

      // eslint-disable-next-line no-await-in-loop
      page = await fetchContentFlowRuns(token, hubId, pagination)

      this.renderPage(page)
    }

    return page
  }

  private renderPage(page: FlowRunsPage): void {
    if (page.runs.length === 0) {
      this.log('No flow runs found.')
      return
    }

    this.log(renderRuns(page.runs))
  }
}
