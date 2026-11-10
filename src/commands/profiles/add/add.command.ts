import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base-commands/base-command.js'
import {ApiError, getApiErrorMessage} from '../../../lib/api-error.js'
import {addProfile, isValidProfileName, profileExists} from '../../../lib/credentials.js'
import {input, password, select} from '../../../lib/prompts.js'
import {fetchHubs} from '../profiles.service.js'

export default class ProfilesAdd extends BaseCommand<typeof ProfilesAdd> {
  static args = {}
  static description = 'Add a profile to store credentials for later CLI use'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name dev --token-file ./token.txt`,
    `<%= config.bin %> <%= command.id %> --name dev --token-file ./token.txt --hub <hub-id>`,
    `<%= config.bin %> <%= command.id %>`,
  ]
  static flags = {
    hub: Flags.string({description: 'ID of the hub to assign to the profile', required: false}),
    name: Flags.string({description: 'Name of the profile', required: false}),
    token: Flags.string({
      description: 'Personal access token but cannot be provided directly; use --token-file instead',
      exclusive: ['token-file'],
      required: false,
    }),
    'token-file': Flags.string({
      description: 'Path to a file containing the personal access token, or "-" to read it from stdin',
      exclusive: ['token'],
      required: false,
    }),
  }

  async run(): Promise<void> {
    const {flags} = this

    if (flags.name === undefined) {
      this.requireInteractive('The --name flag is required')
    }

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

    const token = (await this.resolveToken()).trim()
    if (!token) {
      this.error('A personal access token is required')
    }

    let hubId = flags.hub

    // When the token was entered interactively, offer the available hubs so the
    // user can assign one as part of creating the profile.
    if (hubId === undefined && flags.token === undefined && flags['token-file'] === undefined) {
      let hubs
      try {
        hubs = await fetchHubs(token)
      } catch (error) {
        this.error(
          error instanceof ApiError && (error.statusCode === 401 || error.statusCode === 403)
            ? 'Could not authenticate with the provided token. Check your personal access token and try again.'
            : (getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))),
        )
      }

      if (hubs.length > 0) {
        hubId = await select({
          choices: hubs.map((hub) => ({name: hub.name, value: hub.id})),
          message: 'Select a hub',
        })
      }
    }

    await addProfile(name, hubId === undefined ? {token} : {hubId, token})

    this.log(`Profile "${name}" added`)
  }

  private async resolveToken(): Promise<string> {
    const {flags} = this

    const {value: tokenFromFile} = await this.resolveFlagFile('token-file')

    if (tokenFromFile !== undefined) {
      return tokenFromFile
    }

    if (flags.token !== undefined) {
      this.error(
        'Passing --token directly exposes it in shell history and process listings. Use --token-file instead (accepts a file path or "-" for stdin).',
      )
    }

    this.requireInteractive('The --token-file flag is required (use "-" to read the token from stdin)')

    return password({mask: true, message: 'Personal access token'})
  }
}
