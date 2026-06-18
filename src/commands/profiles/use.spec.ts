import {select} from '@inquirer/prompts'
import {Config} from '@oclif/core'
import {captureOutput, runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {getDefaultProfile} from '../../lib/credentials.js'
import ProfilesUse from './use.js'

vi.mock('@inquirer/prompts', () => ({
  select: vi.fn(),
}))

const selectMock = vi.mocked(select)

describe('profiles use', () => {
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
    await rm(home, {force: true, recursive: true})
  })

  it('sets the default profile with --name', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {stdout} = await runCommand('profiles use --name dev')
    expect(stdout).to.contain('Profile "dev" is now the default')
    expect(await getDefaultProfile()).to.equal('dev')
  })

  it('errors when the profile does not exist', async () => {
    const {error} = await runCommand('profiles use --name missing')
    expect(error?.message).to.contain('Profile "missing" does not exist')
  })

  it('prompts to select a profile when --name is not provided', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles add --name prod --token def456')
    selectMock.mockResolvedValue('prod')

    const {stdout} = await captureOutput(async () => ProfilesUse.run([], config))
    expect(selectMock).toHaveBeenCalledOnce()
    expect(selectMock).toHaveBeenCalledWith(
      expect.objectContaining({
        choices: [{value: 'dev'}, {value: 'prod'}],
        message: 'Select the default profile',
      }),
    )
    expect(stdout).to.contain('Profile "prod" is now the default')
    expect(await getDefaultProfile()).to.equal('prod')
  })

  it('errors when --name is not provided and no profiles exist', async () => {
    const {error} = await captureOutput(async () => ProfilesUse.run([], config))
    expect(error?.message).to.contain('No profiles found')
    expect(selectMock).not.toHaveBeenCalled()
  })

  it('clears the default when the default profile is removed', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles use --name dev')
    expect(await getDefaultProfile()).to.equal('dev')

    await runCommand('profiles remove --name dev --force')
    expect(await getDefaultProfile()).to.equal(undefined)
  })
})
