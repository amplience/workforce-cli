import type {Flow} from '../../../types/flows.js'

import {fetchContentFlows} from '../list/list.service.js'

const EXPORT_PAGE_SIZE = 50

/**
 * Fetch every content flow for the given hub by paginating through the
 * Amplience GraphQL API until there are no further pages.
 */
export async function fetchAllContentFlows(token: string, hubId: string): Promise<Flow[]> {
  const flows: Flow[] = []

  let after: string | undefined

  // Keep requesting pages until the API reports that no further pages remain.
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchContentFlows(token, hubId, {after, first: EXPORT_PAGE_SIZE})

    flows.push(...page.flows)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return flows
}
