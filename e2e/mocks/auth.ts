/**
 * Mocks layer: a handler that makes every request with a given bearer token fail with a GraphQL error, to model an
 * expired or invalid personal access token for a profile.
 */
import {HttpResponse} from 'msw'

import {api} from './api.js'

/**
 * Answers every request carrying the given bearer token with a GraphQL error. Register it after the
 * regular mocks so it wins over them.
 */
export function rejectToken(token: string, message = 'Unauthorized') {
  return api.operation(({request}) =>
    request.headers.get('authorization') === `Bearer ${token}` ? HttpResponse.json({errors: [{message}]}) : undefined,
  )
}
