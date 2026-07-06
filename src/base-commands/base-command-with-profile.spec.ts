import {captureOutput} from '@oclif/test'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import * as credentials from '../lib/credentials.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

class TestCommand extends BaseCommandWithProfile<typeof TestCommand> {
  async run(): Promise<void> {
    const {profile} = this
    this.log(`Hub: ${profile.hubId}, Token: ${profile.token}`)
  }
}

describe('BaseCommandWithProfile', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('profile resolution', () => {
    it('returns profile context when default profile and hub exist', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'test-hub-id', token: 'test-token'})

      const {stdout} = await captureOutput(async () => TestCommand.run([]))
      expect(stdout).toMatchInlineSnapshot(`
        "Hub: test-hub-id, Token: test-token
        "
      `)
    })

    it('errors when no default profile is set', async () => {
      // eslint-disable-next-line unicorn/no-useless-undefined
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('No default profile is set')
    })

    it('errors when profile does not exist', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      // eslint-disable-next-line unicorn/no-useless-undefined
      vi.spyOn(credentials, 'getProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('Profile "test-profile" does not exist')
    })

    it('errors when no hub is assigned', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({token: 'test-token'})

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('No hub is assigned to the default profile')
    })

    it('uses the profile from --profile instead of the default', async () => {
      const getDefaultProfile = vi.spyOn(credentials, 'getDefaultProfile')
      vi.spyOn(credentials, 'getProfile').mockImplementation(async (name) =>
        name === 'other-profile' ? {hubId: 'other-hub-id', token: 'other-token'} : undefined,
      )

      const {stdout} = await captureOutput(async () => TestCommand.run(['--profile', 'other-profile']))
      expect(getDefaultProfile).not.toHaveBeenCalled()
      expect(stdout).toMatchInlineSnapshot(`
        "Hub: other-hub-id, Token: other-token
        "
      `)
    })

    it('errors when the --profile profile does not exist', async () => {
      // eslint-disable-next-line unicorn/no-useless-undefined
      vi.spyOn(credentials, 'getProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run(['--profile', 'missing-profile']))
      expect(error?.message).toContain('Profile "missing-profile" does not exist')
    })

    it('errors referencing the overridden profile when it has no hub', async () => {
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({token: 'other-token'})

      const {error} = await captureOutput(async () => TestCommand.run(['--profile', 'other-profile']))
      expect(error?.message).toContain('No hub is assigned to profile "other-profile"')
    })
  })
})
