import {confirm, input, password, select} from '@inquirer/prompts'
import {Command, Flags} from '@oclif/core'

import {addProfile, isValidProfileName, profileExists} from '../../../lib/credentials.js'
import {isKeychainAvailable} from '../../../lib/keychain.js'
import {fetchHubs} from '../profiles.service.js'

export default class ProfilesAdd extends Command {
  static args = {}
  static description = 'Add a profile to store credentials for later CLI use'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name dev --token <personal-access-token>`,
    `<%= config.bin %> <%= command.id %> --name dev --token <personal-access-token> --hub <hub-id>`,
    `<%= config.bin %> <%= command.id %> --name dev --token <personal-access-token> --keychain`,
    `<%= config.bin %> <%= command.id %>`,
  ]
  static flags = {
    hub: Flags.string({description: 'ID of the hub to assign to the profile', required: false}),
    keychain: Flags.boolean({
      allowNo: true,
      description: 'Store the token in the OS keychain instead of the credentials file',
      required: false,
    }),
    name: Flags.string({char: 'n', description: 'Name of the profile', required: false}),
    token: Flags.string({char: 't', description: 'Personal access token', required: false}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(ProfilesAdd)

    const name = (
      flags.name ??
      (await input({
        message: 'Profile name',
        validate: (value) =>
          isValidProfileName(value.trim()) ||
          'Use lowercase letters, numbers, and hyphens (e.g. "dev" or "staging-eu").',
      }))
    ).trim()
    if (!name) {
      this.error('A profile name is required')
    }

    if (!isValidProfileName(name)) {
      this.error(
        `Invalid profile name "${name}". Use lowercase letters, numbers, and hyphens (e.g. "dev" or "staging-eu").`,
      )
    }

    if (await profileExists(name)) {
      this.error(`Profile "${name}" already exists`)
    }

    const token = (flags.token ?? (await password({mask: true, message: 'Personal access token'}))).trim()
    if (!token) {
      this.error('A personal access token is required')
    }

    let hubId = flags.hub

    // When the token was entered interactively, offer the available hubs so the
    // user can assign one as part of creating the profile.
    if (hubId === undefined && flags.token === undefined) {
      const hubs = await fetchHubs(token)

      if (hubs.length > 0) {
        hubId = await select({
          choices: hubs.map((hub) => ({name: hub.name, value: hub.id})),
          message: 'Select a hub',
        })
      }
    }

    const useKeychain = await this.resolveKeychainChoice(flags.keychain, flags.token !== undefined)

    await addProfile(name, {hubId, token, useKeychain})

    this.log(`Profile "${name}" added`)
    this.log(useKeychain ? 'Token stored securely in the OS keychain.' : 'Token stored in the credentials file.')
  }

  /**
   * Decide where the token should be stored. An explicit `--keychain` /
   * `--no-keychain` flag always wins. Otherwise, when the keychain is available
   * and the run is interactive, the user is asked; non-interactive runs default
   * to the credentials file.
   */
  private async resolveKeychainChoice(keychainFlag: boolean | undefined, nonInteractive: boolean): Promise<boolean> {
    const keychainAvailable = await isKeychainAvailable()

    if (keychainFlag === true) {
      if (!keychainAvailable) {
        this.error('The OS keychain is not available on this system.')
      }

      return true
    }

    if (keychainFlag === false) {
      return false
    }

    if (!keychainAvailable || nonInteractive) {
      return false
    }

    return confirm({
      default: true,
      message: 'Store this token securely in your OS keychain?',
    })
  }
}
