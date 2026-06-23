import {select} from '@inquirer/prompts'
import {Config} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ProfilesSetHub from './set-hub.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('@inquirer/prompts', () => ({
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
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

  it('assigns a hub with --name and --hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {stdout} = await captureOutput(async () => ProfilesSetHub.run(['--name', 'dev', '--hub', 'hub-123'], config))
    expect(stdout).to.contain('Hub "hub-123" assigned to profile "dev"')
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "default": "dev",
        "profiles": {
          "dev": {
            "token": "abc123",
            "hubId": "hub-123"
          }
        }
      }
      "
    `)
  })

  it('errors when the profile does not exist', async () => {
    const {error} = await captureOutput(async () =>
      ProfilesSetHub.run(['--name', 'missing', '--hub', 'hub-123'], config),
    )
    expect(error?.message).to.contain('Profile "missing" does not exist')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesSetHub.run([], config))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('prompts to select a profile and a hub when not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}, prod: {token: 'def456'}}})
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
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "default": "dev",
        "profiles": {
          "dev": {
            "token": "abc123"
          },
          "prod": {
            "token": "def456",
            "hubId": "hub-b"
          }
        }
      }
      "
    `)
  })

  it('sends the profile token as a Bearer credential when fetching hubs', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'secret-token'}}})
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
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    mockHubsResponse([])

    const {error} = await captureOutput(async () => ProfilesSetHub.run(['--name', 'dev'], config))
    expect(error?.message).to.contain('No hubs are available')
    expect(writeFileMock).not.toHaveBeenCalled()
  })
})
