/**
 * Shared layer tests: the mock server (override order, one-off mocks, anonymous mutations, unmatched requests,
 * request log) and the profile store. MSW's own matching is not re-tested here.
 */
import {HttpResponse} from 'msw'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest'

import {api} from '../mocks/api.js'
import {type FakeEnvironment, startFakeEnvironment} from './fake-environment.js'
import {describeOperation} from './mock-server.js'

const GET_FLOW = 'query GetContentFlow($id: ID!) { node(id: $id) { id } }'
const SET_STATUS = 'mutation ($input: SetStatusInput!) { setContentFlowStatus(input: $input) }'

let environment: FakeEnvironment

async function post(query: string, variables: Record<string, unknown> = {}, token = 'fake-token') {
  const response = await fetch(environment.env.GRAPHQL_ENDPOINT, {
    body: JSON.stringify({query, variables}),
    headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
    method: 'POST',
  })
  return response.json() as Promise<{data?: unknown; errors?: Array<{message: string}>}>
}

async function credentials() {
  const file = path.join(environment.home, '.amplience', 'workforce', 'credentials.json')
  return JSON.parse(await readFile(file, 'utf8')) as {default?: string; profiles: Record<string, unknown>}
}

const flowResponse = (id: string) => api.query('GetContentFlow', () => HttpResponse.json({data: {node: {id}}}))

beforeAll(async () => {
  environment = await startFakeEnvironment()
})

beforeEach(async () => {
  await environment.reset()
})

afterAll(async () => {
  await environment.stop()
})

describe('mock server', () => {
  it('lets a later mock override an earlier one for the same request', async () => {
    environment.use(flowResponse('first'))
    expect(await post(GET_FLOW)).toEqual({data: {node: {id: 'first'}}})

    environment.use(flowResponse('second'))
    expect(await post(GET_FLOW)).toEqual({data: {node: {id: 'second'}}})
  })

  it('falls back to the earlier mock once a one-off mock is used', async () => {
    environment.use(flowResponse('always'))
    environment.use(api.query('GetContentFlow', () => HttpResponse.json({data: {node: {id: 'once'}}}), {once: true}))

    expect(await post(GET_FLOW)).toEqual({data: {node: {id: 'once'}}})
    expect(await post(GET_FLOW)).toEqual({data: {node: {id: 'always'}}})
  })

  it('serves anonymous mutations through operation() handlers without MSW warnings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    environment.use(
      flowResponse('named'),
      api.operation(({query, variables}) =>
        query.includes('setContentFlowStatus') && variables.input
          ? HttpResponse.json({data: {setContentFlowStatus: true}})
          : undefined,
      ),
    )

    expect(await post(SET_STATUS, {input: {id: 'a', status: 'ENABLED'}})).toEqual({
      data: {setContentFlowStatus: true},
    })
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('answers unmatched requests with a readable GraphQL error', async () => {
    expect(await post(GET_FLOW)).toEqual({errors: [{message: 'No mock registered for query GetContentFlow'}]})
    expect(await post(SET_STATUS, {input: {}})).toEqual({
      errors: [{message: 'No mock registered for mutation setContentFlowStatus'}],
    })
  })

  it('can answer differently per bearer token', async () => {
    environment.use(
      api.query('GetContentFlow', ({request}) =>
        request.headers.get('authorization') === 'Bearer expired'
          ? HttpResponse.json({errors: [{message: 'Unauthorized'}]})
          : undefined,
      ),
      flowResponse('ok'),
    )

    expect(await post(GET_FLOW, {}, 'expired')).toEqual({errors: [{message: 'Unauthorized'}]})
    expect(await post(GET_FLOW, {}, 'good')).toEqual({data: {node: {id: 'ok'}}})
  })

  it('logs requests and filters the log', async () => {
    environment.use(flowResponse('x'), api.operation(() => HttpResponse.json({data: {setContentFlowStatus: true}})))

    await post(GET_FLOW, {id: 'abc'}, 'token-a')
    await post(SET_STATUS, {input: {id: 'abc'}})

    expect(environment.requests()).toHaveLength(2)
    expect(environment.requests({type: 'mutation'})).toMatchObject([
      {field: 'setContentFlowStatus', operation: undefined, variables: {input: {id: 'abc'}}},
    ])
    expect(environment.requests({operation: 'GetContentFlow'})).toMatchObject([
      {field: 'node', token: 'token-a', variables: {id: 'abc'}},
    ])
    expect(environment.requests({field: 'nothing'})).toEqual([])
  })

  it('serves the request log over HTTP without a control handler', async () => {
    environment.use(flowResponse('x'), api.operation(() => HttpResponse.json({data: {setContentFlowStatus: true}})))
    await post(GET_FLOW, {id: 'abc'})
    await post(SET_STATUS, {input: {id: 'abc'}})

    const log = async (query: string) =>
      (await fetch(`${environment.env.FAKE_API_URL}/__control/requests${query}`)).json() as Promise<unknown>

    expect(await log('?type=mutation&select=field')).toEqual(['setContentFlowStatus'])
    expect(await log('?operation=GetContentFlow&select=variables.id')).toEqual(['abc'])
    expect(await log('?type=mutation&operation=nothing')).toEqual([])
    expect(await log('?field=node')).toMatchObject([{operation: 'GetContentFlow', type: 'query'}])
  })

  it('describes operations without a parser', () => {
    expect(describeOperation('query ListFlows($a: Int = 1, $b: [ID!]) { node(id: $b) { id } }')).toEqual({
      field: 'node',
      operation: 'ListFlows',
      type: 'query',
    })
    expect(describeOperation('{ viewer { id } }')).toEqual({field: 'viewer', operation: undefined, type: 'query'})
    expect(describeOperation('mutation M { alias: deleteThing(id: 1) }')).toEqual({
      field: 'deleteThing',
      operation: 'M',
      type: 'mutation',
    })
  })
})

describe('profiles', () => {
  it('writes the baseline profile and applies changes immediately', async () => {
    expect(await credentials()).toEqual({default: 'e2e', profiles: {e2e: {hubId: 'hub-1', token: 'fake-token'}}})

    await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
    await environment.addProfile('expired', {hubId: 'hub-1', token: 'expired'}, {default: true})

    const written = await credentials()
    expect(written.default).toBe('expired')
    expect(Object.keys(written.profiles)).toEqual(['e2e', 'hub-b', 'expired'])

    await environment.setDefaultProfile('hub-b')
    await environment.removeProfile('expired')
    expect(await credentials()).toMatchObject({default: 'hub-b', profiles: {e2e: {}, 'hub-b': {}}})
  })

  it('restores the baseline and clears mocks on reset', async () => {
    environment.use(flowResponse('x'))
    await environment.addProfile('extra', {token: 't'}, {default: true})
    await post(GET_FLOW)

    await environment.reset()

    expect(await credentials()).toEqual({default: 'e2e', profiles: {e2e: {hubId: 'hub-1', token: 'fake-token'}}})
    expect(environment.requests()).toEqual([])
    expect((await post(GET_FLOW)).errors).toBeDefined()
  })
})
