/**
 * Mocks layer: a handler that makes every request with a given bearer token fail with a GraphQL error, to model an
 * expired or invalid personal access token for a profile.
 */
import {HttpResponse} from 'msw'

import {api} from './api.js'
import unauthorized from './unauthorized.json' with {type: 'json'}

/**
 * Answers every request carrying the given bearer token with an unauthorized GraphQL error. Register it after the
 * regular mocks so it wins over them.
 */
export function rejectToken(token: string) {
  return api.operation(({request}) =>
    request.headers.get('authorization') === `Bearer ${token}` ? HttpResponse.json(unauthorized) : undefined,
  )
}
