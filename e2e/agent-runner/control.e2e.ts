/**
 * Agent layer tests for the `/__control/*` endpoints in ./control.ts, which the qa-runner skill drives with `curl`.
 * The mock server and profile behaviour they build on are covered in ../support/mock-server.e2e.ts.
 */
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest'

import {type FakeEnvironment, startFakeEnvironment} from '../support/fake-environment.js'
import {createControlHandler} from './control.js'

const GET_VIEWER = 'query GetViewer { viewer { id name email } }'

let environment: FakeEnvironment

async function post(query: string, variables: Record<string, unknown> = {}) {
  const response = await fetch(environment.env.GRAPHQL_ENDPOINT, {
    body: JSON.stringify({query, variables}),
    headers: {authorization: 'Bearer fake-token', 'content-type': 'application/json'},
    method: 'POST',
  })
  return response.json() as Promise<{data?: unknown; errors?: Array<{message: string}>}>
}

async function control(method: string, route: string, body?: unknown) {
  const response = await fetch(`${environment.env.FAKE_API_URL}/__control/${route}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    method,
  })
  return {body: (await response.json()) as unknown, status: response.status}
}

async function credentials() {
  const file = path.join(environment.home, '.amplience', 'workforce', 'credentials.json')
  return JSON.parse(await readFile(file, 'utf8')) as {default?: string; profiles: Record<string, unknown>}
}

beforeAll(async () => {
  environment = await startFakeEnvironment({control: createControlHandler})
})

beforeEach(async () => {
  await environment.reset()
})

afterAll(async () => {
  await environment.stop()
})

describe('control endpoints', () => {
  it('registers a mock from a module, export and arguments', async () => {
    const viewer = {email: 'sam@example.com', id: 'user-9', name: 'Sam Smith'}

    const result = await control('POST', 'use', {args: [{viewer}], export: 'whoamiMocks', module: 'whoami.ts'})

    expect(result).toEqual({body: {registered: 2}, status: 200})
    expect(await post(GET_VIEWER)).toEqual({data: {viewer}})
  })

  it('refuses modules outside the mocks directory', async () => {
    const result = await control('POST', 'use', {export: 'startFakeEnvironment', module: '../support/fake-environment.ts'})

    expect(result.status).toBe(500)
    expect(JSON.stringify(result.body)).toContain('outside')
  })

  it('manages profiles and resets', async () => {
    await control('POST', 'use', {export: 'whoamiMocks', module: 'whoami.ts'})
    await post('query GetViewer { viewer { id } }')
    expect(environment.requests()).toHaveLength(1)

    await control('POST', 'profiles', {default: true, hubId: 'hub-2', name: 'hub-b', token: 'token-b'})
    expect(await credentials()).toMatchObject({default: 'hub-b', profiles: {'hub-b': {hubId: 'hub-2'}}})
    await control('DELETE', 'profiles/hub-b')
    expect((await credentials()).profiles).not.toHaveProperty('hub-b')

    await control('POST', 'reset')
    expect(environment.requests()).toEqual([])
    expect((await post('query GetViewer { viewer { id } }')).errors).toBeDefined()
  })

  it('answers 404 for unknown routes', async () => {
    expect((await control('GET', 'nope')).status).toBe(404)
  })
})
