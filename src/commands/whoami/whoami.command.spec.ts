import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import Whoami from './whoami.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

type ViewerData = {email: string; id: string; name: string}
type HubData = {id: string; name: string}

function mockApi(
  viewer: ViewerData,
  hubs: HubData[],
  options: {webhookExists?: boolean; webhookHubId?: string} = {},
) {
  const {webhookExists = true, webhookHubId = 'hub-123'} = options
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    const data = query.includes('GetViewer')
      ? {viewer}
      : query.includes('ListWebhookListeners')
        ? {
            node: {
              webhookListeners: {
                edges:
                  webhookExists && webhookHubId === 'hub-123'
                    ? [
                        {
                          node: {
                            cmsHub: {id: webhookHubId},
                            createdDate: '2026-01-01T00:00:00.000Z',
                            id: 'webhook-1',
                            label: 'Orders',
                            organization: {id: 'org-1'},
                            schema: '{}',
                            security: {__typename: 'WebhookListenerSecurityNone'},
                            updatedDate: '2026-01-02T00:00:00.000Z',
                            url: 'https://hooks.example.com/orders',
                          },
                        },
                      ]
                    : [],
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          }
        : {viewer: {organizations: {edges: [{node: {cmsHubs: hubs, id: 'org-1', name: 'Acme Org'}}]}}}

    return {
      json: async () => ({data}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

describe('whoami', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => Whoami.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('shows the user and assigned hub for the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stdout} = await captureOutput(async () => Whoami.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────┬─────────────────┐
        │  User   │                 │
        ├─────────┼─────────────────┤
        │ Profile │ dev             │
        ├─────────┼─────────────────┤
        │ Name    │ Ada Lovelace    │
        ├─────────┼─────────────────┤
        │ Email   │ ada@example.com │
        ├─────────┼─────────────────┤
        │ ID      │ user-1          │
        └─────────┴─────────────────┘

        ┌─────────────────┬────────────────┐
        │       Hub       │                │
        ├─────────────────┼────────────────┤
        │ Name            │ Production Hub │
        ├─────────────────┼────────────────┤
        │ ID              │ hub-123        │
        ├─────────────────┼────────────────┤
        │ Organization    │ Acme Org       │
        ├─────────────────┼────────────────┤
        │ Organization ID │ org-1          │
        └─────────────────┴────────────────┘
      "
    `)
  })

  it('reports when no hub is assigned', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [])

    const {stdout} = await captureOutput(async () => Whoami.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────┬─────────────────┐
        │  User   │                 │
        ├─────────┼─────────────────┤
        │ Profile │ dev             │
        ├─────────┼─────────────────┤
        │ Name    │ Ada Lovelace    │
        ├─────────┼─────────────────┤
        │ Email   │ ada@example.com │
        ├─────────┼─────────────────┤
        │ ID      │ user-1          │
        └─────────┴─────────────────┘

        ┌────────┬────────────────────────────────────────────────────────────────┐
        │  Hub   │                                                                │
        ├────────┼────────────────────────────────────────────────────────────────┤
        │ Status │ No hub assigned. Assign one with "workforce profiles set-hub". │
        └────────┴────────────────────────────────────────────────────────────────┘
      "
    `)
  })

  it('warns when the assigned hub cannot be found', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-missing', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stdout} = await captureOutput(async () => Whoami.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌─────────┬─────────────────┐
        │  User   │                 │
        ├─────────┼─────────────────┤
        │ Profile │ dev             │
        ├─────────┼─────────────────┤
        │ Name    │ Ada Lovelace    │
        ├─────────┼─────────────────┤
        │ Email   │ ada@example.com │
        ├─────────┼─────────────────┤
        │ ID      │ user-1          │
        └─────────┴─────────────────┘

        ┌────────┬─────────────────────────────────────────────┐
        │  Hub   │                                             │
        ├────────┼─────────────────────────────────────────────┤
        │ ID     │ hub-missing                                 │
        ├────────┼─────────────────────────────────────────────┤
        │ Status │ Hub assigned to this profile was not found. │
        └────────┴─────────────────────────────────────────────┘
      "
    `)
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {result} = await captureOutput<{
      hub: {id: string; name: string; organization: {id: string; name: string}}
      profile: string
      user: {email: string; id: string; name: string}
    }>(async () => Whoami.run(['--json']))

    expect(result).to.deep.equal({
      hub: {id: 'hub-123', name: 'Production Hub', organization: {id: 'org-1', name: 'Acme Org'}},
      profile: 'dev',
      user: {email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'},
    })
  })

  it('returns an empty webhook list when --all is passed and none are configured', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {result} = await captureOutput<{webhooks: unknown[]}>(async () => Whoami.run(['--json', '--all']))

    expect(result?.webhooks).toEqual([])
  })

  it('does not fetch or show webhooks unless --all is passed', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {hubId: 'hub-123', token: 'abc123', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100}}},
      },
    })
    const fetchMock = mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [
      {id: 'hub-123', name: 'Production Hub'},
    ])

    const {result, stdout} = await captureOutput<Record<string, unknown>>(async () => Whoami.run(['--json']))

    expect(result).not.toHaveProperty('webhooks')
    expect(stdout).not.toContain('orders')
    const queries = fetchMock.mock.calls.map(([, init]) => (JSON.parse(init.body) as {query: string}).query)
    expect(queries.some((query) => query.includes('ListWebhookListeners'))).toBe(false)
  })

  it('includes configured webhooks without exposing their secrets', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-123',
          token: 'abc123',
          webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, secret: 'do-not-show'}},
        },
      },
    })
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {result, stdout} = await captureOutput<{
      webhooks: Array<{
        exists: boolean
        id: string
        limitPerHour: number
        name: string
        security: null | string
        url: null | string
      }>
    }>(async () => Whoami.run(['--json', '--all']))

    expect(result?.webhooks).toEqual([
      {
        exists: true,
        id: 'webhook-1',
        limitPerHour: 100,
        name: 'orders',
        security: 'none',
        url: 'https://hooks.example.com/orders',
      },
    ])
    expect(JSON.stringify(result)).not.toContain('do-not-show')
    expect(stdout).not.toContain('do-not-show')
  })

  it('flags a profile webhook that does not exist on the hub', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-123',
          token: 'abc123',
          webhooks: {orders: {id: 'webhook-gone', limitPerHour: 100}},
        },
      },
    })
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}], {
      webhookExists: false,
    })

    const {result} = await captureOutput<{webhooks: Array<Record<string, unknown>>}>(async () => Whoami.run(['--json', '--all']))

    expect(result?.webhooks).toEqual([
      {
        exists: false,
        id: 'webhook-gone',
        limitPerHour: 100,
        name: 'orders',
        security: null,
        url: null,
      },
    ])
  })

  it('flags a profile webhook that belongs to a different hub', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-123',
          token: 'abc123',
          webhooks: {orders: {id: 'webhook-1', limitPerHour: 100}},
        },
      },
    })
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}], {
      webhookHubId: 'other-hub',
    })

    const {result} = await captureOutput<{webhooks: Array<Record<string, unknown>>}>(async () => Whoami.run(['--json', '--all']))

    expect(result?.webhooks).toEqual([
      {
        exists: false,
        id: 'webhook-1',
        limitPerHour: 100,
        name: 'orders',
        security: null,
        url: null,
      },
    ])
  })

  it('renders a warning for a profile webhook that does not exist on the hub', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-123',
          token: 'abc123',
          webhooks: {orders: {id: 'webhook-gone', limitPerHour: 100}},
        },
      },
    })
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}], {
      webhookExists: false,
    })

    const {stdout} = await captureOutput(async () => Whoami.run(['--all']))

    expect(stdout).toContain('WARNING: exists in the profile but not on the hub')
  })

  it('reports the number of profile webhooks with a hint when --all is not passed', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {
        dev: {
          hubId: 'hub-123',
          token: 'abc123',
          webhooks: {
            orders: {id: 'webhook-1', limitPerHour: 100},
            returns: {id: 'webhook-2', limitPerHour: 50},
          },
        },
      },
    })
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stdout} = await captureOutput(async () => Whoami.run([]))

    expect(stdout).toContain('2 webhooks are configured in this profile. Use --all to see webhook information.')
  })
})
