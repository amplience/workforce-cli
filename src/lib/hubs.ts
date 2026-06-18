const GRAPHQL_ENDPOINT = 'https://api.amplience.net/graphql'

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

export type Hub = {
  id: string
  name: string
}

type ListOrgHubsResponse = {
  data?: {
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
  errors?: Array<{message: string}>
}

/**
 * Fetch the CMS hubs available to the holder of the given personal access token
 * from the Amplience GraphQL API. Hubs from every organization the user belongs
 * to are flattened into a single list, sorted alphabetically by name.
 */
export async function fetchHubs(token: string): Promise<Hub[]> {
  let response: Response
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      body: JSON.stringify({query: LIST_ORG_HUBS_QUERY}),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to reach the Amplience API: ${reason}`)
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch hubs: ${response.status} ${response.statusText}`)
  }

  const payload = (await response.json()) as ListOrgHubsResponse

  if (payload.errors && payload.errors.length > 0) {
    throw new Error(`Failed to fetch hubs: ${payload.errors.map((graphQlError) => graphQlError.message).join(', ')}`)
  }

  const edges = payload.data?.viewer?.organizations?.edges ?? []

  const hubs = edges.flatMap((edge) => edge.node?.cmsHubs ?? [])

  return hubs.sort((a, b) => a.name.localeCompare(b.name))
}
