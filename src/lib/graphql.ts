const GRAPHQL_ENDPOINT = process.env.GRAPHQL_ENDPOINT ?? 'https://api.amplience.net/graphql'

type GraphQlResponse<T> = {
  data?: T
  errors?: Array<{message: string}>
}

/**
 * Send a GraphQL query to the Amplience API on behalf of the holder of the given
 * personal access token. `action` is used to build human-readable error messages
 * (e.g. `Failed to fetch hubs: ...`). Optional `variables` are passed alongside
 * the query.
 */
export async function graphqlRequest<T>(
  token: string,
  query: string,
  action: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      body: JSON.stringify({query, variables}),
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
