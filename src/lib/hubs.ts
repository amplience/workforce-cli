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

const GET_VIEWER_QUERY = `query GetViewer {
  viewer {
    id
    name
    email
  }
}`

export type Hub = {
  id: string
  name: string
}

export type Organization = {
  id: string
  name: string
}

export type HubWithOrganization = Hub & {
  organization: Organization
}

export type Viewer = {
  email: string
  id: string
  name: string
}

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

type GetViewerResponse = {
  viewer?: Viewer
}

type GraphQlResponse<T> = {
  data?: T
  errors?: Array<{message: string}>
}

/**
 * Send a GraphQL query to the Amplience API on behalf of the holder of the given
 * personal access token. `action` is used to build human-readable error messages
 * (e.g. `Failed to fetch hubs: ...`).
 */
async function graphqlRequest<T>(token: string, query: string, action: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      body: JSON.stringify({query}),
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
    throw new Error(`Failed to ${action}: ${response.status} ${response.statusText}`)
  }

  const payload = (await response.json()) as GraphQlResponse<T>

  if (payload.errors && payload.errors.length > 0) {
    throw new Error(`Failed to ${action}: ${payload.errors.map((graphQlError) => graphQlError.message).join(', ')}`)
  }

  return payload.data as T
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

/**
 * Fetch the CMS hubs available to the holder of the given personal access token,
 * retaining the organization each hub belongs to. Sorted alphabetically by hub
 * name.
 */
export async function fetchHubsWithOrganizations(token: string): Promise<HubWithOrganization[]> {
  const data = await graphqlRequest<ListOrgHubsResponse>(token, LIST_ORG_HUBS_QUERY, 'fetch hubs')

  const edges = data.viewer?.organizations?.edges ?? []

  const hubs = edges.flatMap((edge) => {
    const {node} = edge
    if (node === undefined) {
      return []
    }

    const organization: Organization = {id: node.id, name: node.name}

    return (node.cmsHubs ?? []).map((hub) => ({id: hub.id, name: hub.name, organization}))
  })

  return hubs.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Fetch the profile of the user that owns the given personal access token from
 * the Amplience GraphQL API.
 */
export async function fetchViewer(token: string): Promise<Viewer> {
  const data = await graphqlRequest<GetViewerResponse>(token, GET_VIEWER_QUERY, 'fetch user information')

  if (data.viewer === undefined) {
    throw new Error('Failed to fetch user information: no viewer was returned')
  }

  return data.viewer
}
