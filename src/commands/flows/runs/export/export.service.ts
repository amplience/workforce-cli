import type {FlowRun, FlowRunsFilter} from '../../../../types/flows.js'

import {fetchContentFlowRuns} from '../list/list.service.js'

const PAGE_SIZE = 50

export async function fetchAllFlowRuns(token: string, hubId: string, filter: FlowRunsFilter = {}): Promise<FlowRun[]> {
  const all: FlowRun[] = []

  let after: string | undefined
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchContentFlowRuns(token, hubId, {after, first: PAGE_SIZE}, filter)

    all.push(...page.runs)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return all
}
