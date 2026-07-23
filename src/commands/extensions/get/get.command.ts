import {Flags} from '@oclif/core'

import type {Extension} from '../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {renderExtension} from './get.presenter.js'
import {fetchExtension} from './get.service.js'

export default class ExtensionsGet extends BaseCommandWithProfile<typeof ExtensionsGet> {
  static description = 'Get an extension by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --json > extension.json`,
  ]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the extension to fetch'}),
  }

  async run(): Promise<Extension> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const extension = await this.withProgress('Fetching extension...', () => fetchExtension(this.profile.token, id))

    if (extension === undefined) {
      this.error(`No extension found with id "${id}". Run "workforce extensions list" to see available extension IDs.`)
    }

    this.log(renderExtension(extension))

    return extension
  }
}
