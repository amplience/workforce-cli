import {confirm, select} from '@inquirer/prompts'
import {Config} from '@oclif/core'
import {captureOutput, runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {listProfiles} from '../../lib/credentials.js'
import ProfilesRemove from './remove.js'

vi.mock('@inquirer/prompts', () => ({
  confirm: vi.fn(),
  select: vi.fn(),
}))

const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)

describe('profiles remove', () => {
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
    confirmMock.mockReset()
    selectMock.mockReset()
  })

  afterEach(async () => {
    process.env.HOME = originalHome
    process.env.USERPROFILE = originalUserProfile
    await rm(home, {force: true, recursive: true})
  })

  it('prompts for confirmation before removing a profile', async () => {
    await runCommand('profiles add --name dev --token abc123')
    confirmMock.mockResolvedValue(true)

    const {stdout} = await captureOutput(async () => ProfilesRemove.run(['--name', 'dev'], config))
    expect(confirmMock).toHaveBeenCalledOnce()
    expect(confirmMock).toHaveBeenCalledWith(expect.objectContaining({message: 'Remove profile "dev"?'}))
    expect(stdout).to.contain('Profile "dev" removed')
    expect(await listProfiles()).to.deep.equal([])
  })

  it('removes an existing profile without confirmation when --force is provided', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {stdout} = await runCommand('profiles remove --name dev --force')
    expect(stdout).to.contain('Profile "dev" removed')

    const {result} = await runCommand<string[]>('profiles list --json')
    expect(result).to.deep.equal([])
  })

  it('aborts without removing when confirmation is declined', async () => {
    await runCommand('profiles add --name dev --token abc123')
    confirmMock.mockResolvedValue(false)

    const {stdout} = await captureOutput(async () => ProfilesRemove.run(['--name', 'dev'], config))
    expect(confirmMock).toHaveBeenCalledOnce()
    expect(stdout).to.contain('Aborted')
    expect(await listProfiles()).to.deep.equal(['dev'])
  })

  it('errors when the profile does not exist', async () => {
    const {error} = await runCommand('profiles remove --name missing --force')
    expect(error?.message).to.contain('Profile "missing" does not exist')
  })

  it('prompts to select a profile when --name is not provided', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles add --name prod --token def456')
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
    expect(await listProfiles()).to.deep.equal(['dev'])
  })

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesRemove.run([], config))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
  })
})
