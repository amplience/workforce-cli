import {runCommand} from '@oclif/test'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

describe('profiles list', () => {
  let home: string
  let originalHome: string | undefined
  let originalUserProfile: string | undefined

  beforeEach(async () => {
    originalHome = process.env.HOME
    originalUserProfile = process.env.USERPROFILE
    home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-'))
    process.env.HOME = home
    process.env.USERPROFILE = home
  })

  afterEach(async () => {
    process.env.HOME = originalHome
    process.env.USERPROFILE = originalUserProfile
    await rm(home, {force: true, recursive: true})
  })

  it('reports when no profiles exist', async () => {
    const {stdout} = await runCommand('profiles list')
    expect(stdout).to.contain('No profiles found')
  })

  it('lists profiles alphabetically', async () => {
    await runCommand('profiles add --name staging --token abc123')
    await runCommand('profiles add --name dev --token abc123')

    const {stdout} = await runCommand('profiles list')
    expect(stdout).to.contain('dev')
    expect(stdout).to.contain('staging')
    expect(stdout.indexOf('dev')).to.be.lessThan(stdout.indexOf('staging'))
  })

  it('returns profiles as JSON', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {result} = await runCommand<string[]>('profiles list --json')
    expect(result).to.deep.equal(['dev'])
  })
})
