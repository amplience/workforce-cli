import {runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

type ViewerData = {email: string; id: string; name: string}
type HubData = {id: string; name: string}

function mockApi(viewer: ViewerData, hubs: HubData[]): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    const data = query.includes('GetViewer')
      ? {viewer}
      : {viewer: {organizations: {edges: [{node: {cmsHubs: hubs, id: 'org-1', name: 'Acme Org'}}]}}}

    return {
      json: async () => ({data}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

describe('whoami', () => {
  let home: string
  let originalHome: string | undefined
  let originalUserProfile: string | undefined

  beforeEach(async () => {
    originalHome = process.env.HOME
    originalUserProfile = process.env.USERPROFILE
    home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-'))
    process.env.HOME = home
    process.env.USERPROFILE = home
  })

  afterEach(async () => {
    process.env.HOME = originalHome
    process.env.USERPROFILE = originalUserProfile
    vi.unstubAllGlobals()
    await rm(home, {force: true, recursive: true})
  })

  it('errors when no default profile is set', async () => {
    const {error} = await runCommand('whoami')
    expect(error?.message).to.contain('No default profile is set')
  })

  it('shows the user and assigned hub for the default profile', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stdout} = await runCommand('whoami')
    expect(stdout).to.contain('Ada Lovelace')
    expect(stdout).to.contain('ada@example.com')
    expect(stdout).to.contain('Production Hub')
    expect(stdout).to.contain('Acme Org')
  })

  it('reports when no hub is assigned', async () => {
    await runCommand('profiles add --name dev --token abc123')
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [])

    const {stdout} = await runCommand('whoami')
    expect(stdout).to.contain('Ada Lovelace')
    expect(stdout).to.contain('No hub is assigned')
  })

  it('warns when the assigned hub cannot be found', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-missing')
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stderr, stdout} = await runCommand('whoami')
    expect(stderr).to.contain('was not found')
    expect(stdout).to.contain('was not found')
  })

  it('returns the result as JSON', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles set-hub --name dev --hub hub-123')
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {result} = await runCommand<{
      hub: {id: string; name: string; organization: {id: string; name: string}}
      profile: string
      user: {email: string; id: string; name: string}
    }>('whoami --json')

    expect(result).to.deep.equal({
      hub: {id: 'hub-123', name: 'Production Hub', organization: {id: 'org-1', name: 'Acme Org'}},
      profile: 'dev',
      user: {email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'},
    })
  })
})
