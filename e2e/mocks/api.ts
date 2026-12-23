/**
 * Mocks layer: the shared MSW GraphQL link every mock is attached to, plus helpers that answer a request with a
 * JSON file. Mocks that only one spec uses live next to that spec; this folder holds the ones shared by several.
 */
import {HttpResponse} from 'msw'
import {graphql} from 'msw/graphql'

// The CLI always posts to `<GRAPHQL_ENDPOINT>`, which the mock server serves at /graphql.
export const api = graphql.link('*/graphql')

/** A complete GraphQL response body (`data` and/or `errors`), as stored in a mock JSON file. */
export type GraphqlResponseBody = Record<string, unknown>

/** Answers the named query with the given JSON file contents. */
export function mockQuery(operation: string, body: GraphqlResponseBody) {
  return api.query(operation, () => HttpResponse.json(body))
}

/** Answers the named mutation with the given JSON file contents. */
export function mockMutation(operation: string, body: GraphqlResponseBody) {
  return api.mutation(operation, () => HttpResponse.json(body))
}

/** Answers an anonymous operation whose query text contains `text`; the operation name cannot be matched. */
export function mockOperationContaining(text: string, body: GraphqlResponseBody) {
  return api.operation(({query}) => (query.includes(text) ? HttpResponse.json(body) : undefined))
}
