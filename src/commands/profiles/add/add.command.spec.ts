import {confirm, input, password, select} from '@inquirer/prompts'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {isKeychainAvailable, setToken} from '../../../lib/keychain.js'
import ProfilesAdd from './add.command.js'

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
  confirm: vi.fn(),
  input: vi.fn(),
  password: vi.fn(),
  select: vi.fn(),
}))

vi.mock('../../../lib/keychain.js', () => ({
  deleteToken: vi.fn(),
  getToken: vi.fn(),
  isKeychainAvailable: vi.fn(),
  KEYCHAIN_SERVICE: 'workforce-cli',
  setToken: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const passwordMock = vi.mocked(password)
const selectMock = vi.mocked(select)
const confirmMock = vi.mocked(confirm)
const isKeychainAvailableMock = vi.mocked(isKeychainAvailable)
const setTokenMock = vi.mocked(setToken)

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

describe('profiles add', () => {
  let store: string | undefined

  beforeEach(() => {
    isKeychainAvailableMock.mockResolvedValue(false)
    // eslint-disable-next-line unicorn/no-useless-undefined
    setTokenMock.mockResolvedValue(undefined)

    readFileMock.mockImplementation(async () => {
      if (store === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return store
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      store = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    store = undefined
  })

  it('adds a profile with flags', async () => {
    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))
    expect(stdout).toEqual(`Profile "dev" added\nToken stored in the credentials file.\n`)
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('errors when the profile already exists', async () => {
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))

    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'xyz789']))
    expect(error?.message).to.contain('Profile "dev" already exists')
    expect(writeFileMock).toHaveBeenCalledOnce() // we called ProfilesAdd.run twice here, once it failed
  })

  it('errors when the profile name is not a valid slug', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'My Profile', '--token', 'abc123']))
    expect(error?.message).to.contain('Invalid profile name')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('accepts a kebab-case profile name', async () => {
    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'staging-eu', '--token', 'abc123']))
    expect(stdout).toEqual(`Profile "staging-eu" added\nToken stored in the credentials file.\n`)
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "staging-eu": {
            "token": "abc123"
          }
        },
        "default": "staging-eu"
      }
      "
    `)
  })

  it('marks the first profile as the default', async () => {
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))

    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('does not change the default when adding additional profiles', async () => {
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))
    await captureOutput(async () => ProfilesAdd.run(['--name', 'prod', '--token', 'def456']))

    expect(writeFileMock.mock.calls[1][1]).toMatchInlineSnapshot(`
      "{
        "default": "dev",
        "profiles": {
          "dev": {
            "token": "abc123"
          },
          "prod": {
            "token": "def456"
          }
        }
      }
      "
    `)
  })

  it('fetches hubs and stores the selected hub when the token is entered interactively', async () => {
    passwordMock.mockResolvedValue('abc123')
    selectMock.mockResolvedValue('hub-2')
    mockHubsResponse([
      {id: 'hub-1', name: 'Alpha'},
      {id: 'hub-2', name: 'Beta'},
    ])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    expect(stdout).toEqual(`Profile "dev" added\nToken stored in the credentials file.\n`)
    expect(fetch).toHaveBeenCalledOnce()
    expect(selectMock).toHaveBeenCalledWith({
      choices: [
        {name: 'Alpha', value: 'hub-1'},
        {name: 'Beta', value: 'hub-2'},
      ],
      message: 'Select a hub',
    })
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "hubId": "hub-2",
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('does not prompt for a hub when none are available', async () => {
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    expect(stdout).toEqual(`Profile "dev" added\nToken stored in the credentials file.\n`)
    expect(fetch).toHaveBeenCalledOnce()
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('does not fetch hubs when the token is provided via flag', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(selectMock).not.toHaveBeenCalled()
  })

  it('does not fetch hubs when the hub is provided via flag', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    passwordMock.mockResolvedValue('abc123')

    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--hub', 'hub-1']))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "hubId": "hub-1",
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('prompts for the profile name when no name flag is provided', async () => {
    inputMock.mockResolvedValue('dev')
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--token', 'abc123']))

    expect(inputMock).toHaveBeenCalledOnce()
    expect(stdout).toEqual(`Profile "dev" added\nToken stored in the credentials file.\n`)
  })

  it('stores the token in the keychain and omits it from the file when --keychain is passed', async () => {
    isKeychainAvailableMock.mockResolvedValue(true)

    const {stdout} = await captureOutput(async () =>
      ProfilesAdd.run(['--name', 'dev', '--token', 'abc123', '--keychain']),
    )

    expect(stdout).toEqual(`Profile "dev" added\nToken stored securely in the OS keychain.\n`)
    expect(setTokenMock).toHaveBeenCalledWith('dev', 'abc123')
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "tokenStorage": "keychain"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('errors when --keychain is passed but the keychain is unavailable', async () => {
    isKeychainAvailableMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      ProfilesAdd.run(['--name', 'dev', '--token', 'abc123', '--keychain']),
    )

    expect(error?.message).to.contain('The OS keychain is not available on this system.')
    expect(setTokenMock).not.toHaveBeenCalled()
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('stores the token in the file when --no-keychain is passed even if the keychain is available', async () => {
    isKeychainAvailableMock.mockResolvedValue(true)

    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123', '--no-keychain']))

    expect(setTokenMock).not.toHaveBeenCalled()
    expect(confirmMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {
          "dev": {
            "token": "abc123"
          }
        },
        "default": "dev"
      }
      "
    `)
  })

  it('prompts to use the keychain for an interactive run and stores there when confirmed', async () => {
    isKeychainAvailableMock.mockResolvedValue(true)
    passwordMock.mockResolvedValue('abc123')
    confirmMock.mockResolvedValue(true)
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    expect(confirmMock).toHaveBeenCalledWith({
      default: true,
      message: 'Store this token securely in your OS keychain?',
    })
    expect(setTokenMock).toHaveBeenCalledWith('dev', 'abc123')
    expect(stdout).toEqual(`Profile "dev" added\nToken stored securely in the OS keychain.\n`)
  })

  it('does not prompt for the keychain on non-interactive runs', async () => {
    isKeychainAvailableMock.mockResolvedValue(true)

    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))

    expect(confirmMock).not.toHaveBeenCalled()
    expect(setTokenMock).not.toHaveBeenCalled()
  })
})
