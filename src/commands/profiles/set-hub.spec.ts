import {select} from '@inquirer/prompts'
import {Config} from '@oclif/core'
import {captureOutput, runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {getProfile} from '../../lib/credentials.js'
import ProfilesSetHub from './set-hub.js'

vi.mock('@inquirer/prompts', () => ({
  select: vi.fn(),
}))

const selectMock = vi.mocked(select)

function mockHubsResponse(hubs: Array<{id: string; name: string}>): void {
  const fetchMock = vi.fn().mockResolvedValue({
    json: async () => ({
      data: {viewer: {organizations: {edges: [{node: {cmsHubs: hubs, id: 'org-1', name: 'Org'}}]}}},
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  })
  vi.stubGlobal('fetch', fetchMock)
}

describe('profiles set-hub', () => {
  let config: Config
  let home: string
  let originalHome: string | undefined
  let originalUserProfile: string | undefined

  beforeEach(async () => {
    originalHome = process.env.HOME
    originalUserProfile = process.env.USERPROFILE
    home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-'))
    process.env.HOME = home
    process.env.USERPROFILE = home
    config = await Config.load({root: process.cwd()})
    selectMock.mockReset()
  })

  afterEach(async () => {
    process.env.HOME = originalHome
    process.env.USERPROFILE = originalUserProfile
    vi.unstubAllGlobals()
    await rm(home, {force: true, recursive: true})
  })

  it('assigns a hub with --name and --hub', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {stdout} = await runCommand('profiles set-hub --name dev --hub hub-123')
    expect(stdout).to.contain('Hub "hub-123" assigned to profile "dev"')
    expect((await getProfile('dev'))?.hubId).to.equal('hub-123')
  })

  it('errors when the profile does not exist', async () => {
    const {error} = await runCommand('profiles set-hub --name missing --hub hub-123')
    expect(error?.message).to.contain('Profile "missing" does not exist')
  })

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesSetHub.run([], config))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
  })

  it('prompts to select a profile and a hub when not provided', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles add --name prod --token def456')
    mockHubsResponse([
      {id: 'hub-a', name: 'Alpha'},
      {id: 'hub-b', name: 'Beta'},
    ])
    selectMock.mockResolvedValueOnce('prod').mockResolvedValueOnce('hub-b')

    const {stdout} = await captureOutput(async () => ProfilesSetHub.run([], config))

    expect(selectMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        choices: [{value: 'dev'}, {value: 'prod'}],
        message: 'Select a profile',
      }),
    )
    expect(selectMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        choices: [
          {name: 'Alpha', value: 'hub-a'},
          {name: 'Beta', value: 'hub-b'},
        ],
        message: 'Select a hub',
      }),
    )
    expect(stdout).to.contain('Hub "hub-b" assigned to profile "prod"')
    expect((await getProfile('prod'))?.hubId).to.equal('hub-b')
  })

  it('sends the profile token as a Bearer credential when fetching hubs', async () => {
    await runCommand('profiles add --name dev --token secret-token')
    mockHubsResponse([{id: 'hub-a', name: 'Alpha'}])
    selectMock.mockResolvedValueOnce('hub-a')

    await captureOutput(async () => ProfilesSetHub.run(['--name', 'dev'], config))

    expect(fetch).toHaveBeenCalledWith(
      'https://api.amplience.net/graphql',
      expect.objectContaining({
        headers: expect.objectContaining({authorization: 'Bearer secret-token'}),
        method: 'POST',
      }),
    )
  })

  it('errors when no hubs are available', async () => {
    await runCommand('profiles add --name dev --token abc123')
    mockHubsResponse([])

    const {error} = await captureOutput(async () => ProfilesSetHub.run(['--name', 'dev'], config))
    expect(error?.message).to.contain('No hubs are available')
  })
})
