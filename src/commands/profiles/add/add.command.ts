import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {ApiError, getApiErrorMessage} from '../../../lib/api-error.js'
import {addProfile, isValidProfileName, profileExists} from '../../../lib/credentials.js'
import {input, password, select} from '../../../lib/prompts.js'
import {fetchHubs} from '../profiles.service.js'

export default class ProfilesAdd extends BaseCommand<typeof ProfilesAdd> {
  static args = {}
  static description = 'Add a profile to store credentials for later CLI use.'
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --name dev --token-file ./token.txt`,
    `<%= config.bin %> <%= command.id %> --name dev --token-file ./token.txt --hub 5f9b2c1d4e6a7b8c9d0e1f23`,
  ]
  static flags = {
    hub: Flags.string({description: 'The id of the hub to assign to the profile.', required: false}),
    name: Flags.string({description: 'Name of the profile.', required: false}),
    'token-file': Flags.string({
      description: 'Path to a file containing the personal access token, or "-" to read it from stdin.',
      required: false,
    }),
  }

  async run(): Promise<void> {
    const {value: rawName} = await this.resolveFlagValue('name', {
      prompt: () =>
        input({
          message: 'Profile name',
          validate: (value) =>
            isValidProfileName(value.trim()) ||
            'Use lowercase letters, numbers, and hyphens (e.g. "dev" or "staging-eu").',
        }),
      required: true,
    })

    const name = rawName.trim()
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

    const {value: rawToken} = await this.resolveFlagFile('token-file', {
      prompt: () => password({mask: true, message: 'Personal access token'}),
      required: true,
      strict: 'flag',
    })
    const token = rawToken.trim()
    if (!token) {
      this.error('A personal access token is required')
    }

    // When the token was entered interactively, offer the available hubs so the
    // user can assign one as part of creating the profile.
    const tokenEntered = this.flags['token-file'] === undefined
    const {value: hubId} = await this.resolveFlagValue('hub', {
      prompt: tokenEntered ? () => this.promptForHub(token) : undefined,
    })

    await addProfile(name, hubId === undefined ? {token} : {hubId, token})

    this.log(`Profile "${name}" added`)
  }

  private async promptForHub(token: string): Promise<string | undefined> {
    let hubs
    try {
      hubs = await fetchHubs(token)
    } catch (error) {
      return this.error(
        error instanceof ApiError && (error.statusCode === 401 || error.statusCode === 403)
          ? 'Could not authenticate with the provided token. Check your personal access token and try again.'
          : (getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))),
      )
    }

    if (hubs.length === 0) {
      return undefined
    }

    return select({
      choices: hubs.map((hub) => ({name: hub.name, value: hub.id})),
      message: 'Select a hub',
    })
  }
}
