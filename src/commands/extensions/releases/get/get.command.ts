import {Flags} from '@oclif/core'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {renderExtensionRelease} from './get.presenter.js'
import {fetchExtensionRelease} from './get.service.js'

export default class ExtensionsReleasesGet extends BaseCommandWithProfile<typeof ExtensionsReleasesGet> {
  static description = 'Get an extension release by id on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --json > release.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the extension release to fetch.'}),
  }

  async run(): Promise<ExtensionRelease> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension release ID'}),
      required: true,
    })

    const release = await this.withProgress('Fetching extension release...', () =>
      fetchExtensionRelease(this.profile.token, id),
    )

    if (release === undefined) {
      this.error(
        `No extension release found with id "${id}". Run "workforce extensions list" to see available extensions.`,
      )
    }

    this.log(renderExtensionRelease(release))

    return release
  }
}
