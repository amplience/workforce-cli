import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {select} from '../../../lib/prompts.js'
import ProfilesRemove from '../remove/index.js'
import ProfilesUse from './use.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const selectMock = vi.mocked(select)

describe('profiles use', () => {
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
    storedProfiles = undefined
  })

  it('sets the default profile with --name', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}, prod: {token: 'def456'}}})

    const {stdout} = await captureOutput(async () => ProfilesUse.run(['--name', 'prod']))
    expect(stdout).toEqual(`Profile "prod" is now the default\n`)
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "default": "prod",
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

  it('errors when the profile does not exist', async () => {
    const {error} = await captureOutput(async () => ProfilesUse.run(['--name', 'missing']))
    expect(error?.message).to.contain('Profile "missing" does not exist')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('prompts to select a profile when --name is not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}, prod: {token: 'def456'}}})
    selectMock.mockResolvedValue('prod')

    const {stdout} = await captureOutput(async () => ProfilesUse.run([]))
    expect(selectMock).toHaveBeenCalledOnce()
    expect(selectMock).toHaveBeenCalledWith(
      expect.objectContaining({
        choices: [{value: 'dev'}, {value: 'prod'}],
        message: 'Select the default profile',
      }),
    )
    expect(stdout).toEqual(`Profile "prod" is now the default\n`)
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "default": "prod",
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

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesUse.run([]))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('errors without prompting when --name is not provided and the terminal is not interactive', async () => {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})

    const {error} = await captureOutput(async () => ProfilesUse.run([]))
    expect(error?.message).to.contain('The --name flag is required')
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('clears the default when the default profile is removed', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    await captureOutput(async () => ProfilesUse.run(['--name', 'dev']))
    await captureOutput(async () => ProfilesRemove.run(['--name', 'dev', '--force']))

    expect(writeFileMock.mock.calls.at(-1)?.[1]).toMatchInlineSnapshot(`
      "{
        "profiles": {}
      }
      "
    `)
  })
})
