import {runCommand} from '@oclif/test'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

describe('profiles add', () => {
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

  it('adds a profile with flags', async () => {
    const {stdout} = await runCommand('profiles add --name dev --token abc123')
    expect(stdout).to.contain('Profile "dev" added')

    const credentialsPath = path.join(home, '.amplience', 'workforce', 'credentials.json')
    const credentials = JSON.parse(await readFile(credentialsPath, 'utf8'))
    expect(credentials.profiles.dev.token).to.equal('abc123')
  })

  it('errors when the profile already exists', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const {error} = await runCommand('profiles add --name dev --token xyz789')
    expect(error?.message).to.contain('Profile "dev" already exists')
  })

  it('errors when the profile name is not a valid slug', async () => {
    const {error} = await runCommand('profiles add --name "My Profile" --token abc123')
    expect(error?.message).to.contain('Invalid profile name')
  })

  it('accepts a kebab-case profile name', async () => {
    const {stdout} = await runCommand('profiles add --name staging-eu --token abc123')
    expect(stdout).to.contain('Profile "staging-eu" added')
  })

  it('marks the first profile as the default', async () => {
    await runCommand('profiles add --name dev --token abc123')

    const credentialsPath = path.join(home, '.amplience', 'workforce', 'credentials.json')
    const credentials = JSON.parse(await readFile(credentialsPath, 'utf8'))
    expect(credentials.default).to.equal('dev')
  })

  it('does not change the default when adding additional profiles', async () => {
    await runCommand('profiles add --name dev --token abc123')
    await runCommand('profiles add --name prod --token def456')

    const credentialsPath = path.join(home, '.amplience', 'workforce', 'credentials.json')
    const credentials = JSON.parse(await readFile(credentialsPath, 'utf8'))
    expect(credentials.default).to.equal('dev')
  })
})
