import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {input, password, select} from '../../../lib/prompts.js'
import ProfilesAdd from './add.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  input: vi.fn(),
  password: vi.fn(),
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const passwordMock = vi.mocked(password)
const selectMock = vi.mocked(select)

/**
 * A minimal non-TTY stdin replacement that yields the given piped data once,
 * mirroring how a real piped `process.stdin` is consumed to EOF (see
 * `base-command-with-profile.stdin.spec.ts`).
 */
function fakeStdin(data: string): NodeJS.ReadStream {
  return {
    isTTY: false,
    setEncoding: vi.fn(),
    async *[Symbol.asyncIterator]() {
      yield data
    },
  } as unknown as NodeJS.ReadStream
}

function setStdin(stream: NodeJS.ReadStream): void {
  Object.defineProperty(process, 'stdin', {configurable: true, get: () => stream})
}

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
  const originalStdinDescriptor = Object.getOwnPropertyDescriptor(process, 'stdin')

  beforeEach(() => {
    statMock.mockRejectedValue(new Error('ENOENT'))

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

    if (originalStdinDescriptor) {
      Object.defineProperty(process, 'stdin', originalStdinDescriptor)
    }
  })

  it('adds a profile with flags', async () => {
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))
    expect(stdout).toEqual(`Profile "dev" added\n`)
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
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))
    expect(error?.message).to.contain('Profile "dev" already exists')
    expect(writeFileMock).toHaveBeenCalledOnce() // we called ProfilesAdd.run twice here, once it failed
  })

  it('errors when the profile name is not a valid slug', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'My Profile']))
    expect(error?.message).to.contain('Invalid profile name')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('accepts a kebab-case profile name', async () => {
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'staging-eu']))
    expect(stdout).toEqual(`Profile "staging-eu" added\n`)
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
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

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
    passwordMock.mockResolvedValueOnce('abc123')
    mockHubsResponse([])
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    passwordMock.mockResolvedValueOnce('def456')
    mockHubsResponse([])
    await captureOutput(async () => ProfilesAdd.run(['--name', 'prod']))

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

    expect(stdout).toEqual(`Profile "dev" added\n`)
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

    expect(stdout).toEqual(`Profile "dev" added\n`)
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

  it('does not fetch hubs when the token is provided via --token-file', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    statMock.mockResolvedValueOnce({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockImplementation(async (filePath) => {
      if (filePath === './token.txt') {
        return 'abc123'
      }

      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
    })

    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token-file', './token.txt']))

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
    passwordMock.mockResolvedValue('abc123')
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run([]))

    expect(inputMock).toHaveBeenCalledOnce()
    expect(stdout).toEqual(`Profile "dev" added\n`)
  })

  it('errors without prompting when --name is not provided and --no-input is used', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--no-input']))

    expect(error?.message).to.contain('The --name flag is required')
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('errors without prompting for the token when --token-file is omitted and --no-input is used', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--no-input']))

    expect(error?.message).to.contain('The --token-file flag is required')
    expect(passwordMock).not.toHaveBeenCalled()
  })

  it('treats a prompted token as literal text, never a file path', async () => {
    passwordMock.mockResolvedValue('./token.txt')
    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    mockHubsResponse([])

    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev']))

    expect(stdout).toEqual(`Profile "dev" added\n`)
    expect(writeFileMock.mock.calls[0][1]).toContain('./token.txt')
  })

  it('rejects the removed --token flag', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123']))

    expect(error?.message).to.contain('Nonexistent flag: --token')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('reads the token from a file via --token-file, without warning or fetching hubs', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    statMock.mockResolvedValueOnce({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockImplementation(async (filePath) => {
      if (filePath === './token.txt') {
        return 'file-token-value'
      }

      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
    })

    const {stderr, stdout} = await captureOutput(async () =>
      ProfilesAdd.run(['--name', 'dev', '--token-file', './token.txt']),
    )

    expect(stdout).toEqual(`Profile "dev" added\n`)
    expect(stderr).toEqual('')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toContain('file-token-value')
  })

  it('errors when the --token-file path does not exist', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token-file', './missing.txt']))

    expect(error?.message).to.contain('must be the path to an existing file, or "-" to read from stdin')
    expect(error?.message).not.to.contain('missing.txt')
  })

  it('errors when the --token-file value is inline text, not a file', async () => {
    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token-file', 'hunter2']))

    expect(error?.message).to.contain('must be the path to an existing file, or "-" to read from stdin')
    expect(error?.message).not.to.contain('hunter2')
  })

  it('reads the token from stdin via --token-file -, without warning or fetching hubs', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    setStdin(fakeStdin('stdin-token-value'))

    const {stderr, stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token-file', '-']))

    expect(stdout).toEqual(`Profile "dev" added\n`)
    expect(stderr).toEqual('')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toContain('stdin-token-value')
  })
})
