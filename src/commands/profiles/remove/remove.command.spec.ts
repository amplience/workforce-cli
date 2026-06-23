import {confirm, select} from '@inquirer/prompts'
import {Config} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ProfilesRemove from './remove.command.js'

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
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)

describe('profiles remove', () => {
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
    storedProfiles = undefined
  })

  it('prompts for confirmation before removing a profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    confirmMock.mockResolvedValue(true)

    const {stdout} = await captureOutput(async () => ProfilesRemove.run(['--name', 'dev'], config))
    expect(confirmMock).toHaveBeenCalledOnce()
    expect(confirmMock).toHaveBeenCalledWith(expect.objectContaining({message: 'Remove profile "dev"?'}))
    expect(stdout).to.contain('Profile "dev" removed')
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {}
      }
      "
    `)
  })

  it('removes an existing profile without confirmation when --force is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {stdout} = await captureOutput(async () => ProfilesRemove.run(['--name', 'dev', '--force'], config))
    expect(stdout).to.contain('Profile "dev" removed')
    expect(confirmMock).not.toHaveBeenCalled()
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "profiles": {}
      }
      "
    `)
  })

  it('aborts without removing when confirmation is declined', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})
    confirmMock.mockResolvedValue(false)

    const {stdout} = await captureOutput(async () => ProfilesRemove.run(['--name', 'dev'], config))
    expect(confirmMock).toHaveBeenCalledOnce()
    expect(stdout).to.contain('Aborted')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('errors when the profile does not exist', async () => {
    const {error} = await captureOutput(async () => ProfilesRemove.run(['--name', 'missing', '--force'], config))
    expect(error?.message).to.contain('Profile "missing" does not exist')
    expect(writeFileMock).not.toHaveBeenCalled()
  })

  it('prompts to select a profile when --name is not provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}, prod: {token: 'def456'}}})
    selectMock.mockResolvedValue('prod')
    confirmMock.mockResolvedValue(true)

    const {stdout} = await captureOutput(async () => ProfilesRemove.run([], config))
    expect(selectMock).toHaveBeenCalledOnce()
    expect(selectMock).toHaveBeenCalledWith(
      expect.objectContaining({
        choices: [{value: 'dev'}, {value: 'prod'}],
        message: 'Select a profile to remove',
      }),
    )
    expect(stdout).to.contain('Profile "prod" removed')
    expect(writeFileMock.mock.calls[0][1]).toMatchInlineSnapshot(`
      "{
        "default": "dev",
        "profiles": {
          "dev": {
            "token": "abc123"
          }
        }
      }
      "
    `)
  })

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesRemove.run([], config))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
    expect(writeFileMock).not.toHaveBeenCalled()
  })
})
