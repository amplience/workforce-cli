import type {Hub} from '../../types/hubs.js'

import {graphqlRequest} from '../../lib/graphql.js'

const LIST_ORG_HUBS_QUERY = `query listOrgHubs {
  viewer {
    organizations {
      edges {
        node {
          id
          name
          cmsHubs {
            id
            name
          }
        }
      }
    }
  }
}`

type ListOrgHubsResponse = {
  viewer?: {
    organizations?: {
      edges?: Array<{
        node?: {
          cmsHubs?: Array<{id: string; name: string}>
          id: string
          name: string
        }
      }>
    }
  }
}

/**
 * Fetch the CMS hubs available to the holder of the given personal access token
 * from the Amplience GraphQL API. Hubs from every organization the user belongs
 * to are flattened into a single list, sorted alphabetically by name.
 */
export async function fetchHubs(token: string): Promise<Hub[]> {
  const data = await graphqlRequest<ListOrgHubsResponse>(token, LIST_ORG_HUBS_QUERY, 'fetch hubs')

  const edges = data.viewer?.organizations?.edges ?? []

  const hubs = edges.flatMap((edge) => edge.node?.cmsHubs ?? [])

  return hubs.sort((a, b) => a.name.localeCompare(b.name))
}

export async function fetchHubName(token: string, hubId: string): Promise<string> {
  const hubs = await fetchHubs(token)
  return hubs.find((h) => h.id === hubId)?.name ?? hubId
}
