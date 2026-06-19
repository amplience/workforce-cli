import {Config} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ProfilesAdd from './add.js'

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

describe('profiles add', () => {
  let config: Config
  let store: string | undefined

  beforeEach(async () => {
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

    config = await Config.load({root: process.cwd()})
  })

  afterEach(() => {
    vi.clearAllMocks()
    store = undefined
  })

  it('adds a profile with flags', async () => {
    const {stdout} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123'], config))
    expect(stdout).to.contain('Profile "dev" added')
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
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123'], config))

    const {error} = await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'xyz789'], config))
    expect(error?.message).to.contain('Profile "dev" already exists')
    expect(writeFileMock).toHaveBeenCalledOnce() // we called ProfilesAdd.run twice here, once it failed
  })

  it('errors when the profile name is not a valid slug', async () => {
    const {error} = await captureOutput(async () =>
      ProfilesAdd.run(['--name', 'My Profile', '--token', 'abc123'], config),
    )
    expect(error?.message).to.contain('Invalid profile name')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('accepts a kebab-case profile name', async () => {
    const {stdout} = await captureOutput(async () =>
      ProfilesAdd.run(['--name', 'staging-eu', '--token', 'abc123'], config),
    )
    expect(stdout).to.contain('Profile "staging-eu" added')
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
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123'], config))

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
    await captureOutput(async () => ProfilesAdd.run(['--name', 'dev', '--token', 'abc123'], config))
    await captureOutput(async () => ProfilesAdd.run(['--name', 'prod', '--token', 'def456'], config))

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
})
