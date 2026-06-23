import {Config} from '@oclif/core'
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
  let config: Config
  let storedProfiles: string | undefined

  beforeEach(async () => {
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

    config = await Config.load({root: process.cwd()})
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => Whoami.run([], config))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('shows the user and assigned hub for the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stdout} = await captureOutput(async () => Whoami.run([], config))
    expect(stdout).to.contain('Ada Lovelace')
    expect(stdout).to.contain('ada@example.com')
    expect(stdout).to.contain('Production Hub')
    expect(stdout).to.contain('Acme Org')
  })

  it('reports when no hub is assigned', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [])

    const {stdout} = await captureOutput(async () => Whoami.run([], config))
    expect(stdout).to.contain('Ada Lovelace')
    expect(stdout).to.contain('No hub is assigned')
  })

  it('warns when the assigned hub cannot be found', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-missing', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {stderr, stdout} = await captureOutput(async () => Whoami.run([], config))
    expect(stderr).to.contain('was not found')
    expect(stdout).to.contain('was not found')
  })

  it('returns the result as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockApi({email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'}, [{id: 'hub-123', name: 'Production Hub'}])

    const {result} = await captureOutput<{
      hub: {id: string; name: string; organization: {id: string; name: string}}
      profile: string
      user: {email: string; id: string; name: string}
    }>(async () => Whoami.run(['--json'], config))

    expect(result).to.deep.equal({
      hub: {id: 'hub-123', name: 'Production Hub', organization: {id: 'org-1', name: 'Acme Org'}},
      profile: 'dev',
      user: {email: 'ada@example.com', id: 'user-1', name: 'Ada Lovelace'},
    })
  })
})
