import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {deleteExtension} from './delete.service.js'

export default class ExtensionsDelete extends BaseCommandWithProfile<typeof ExtensionsDelete> {
  static description = 'Delete an extension for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the extension to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete extension "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting extension...', () => deleteExtension(this.profile.token, id))

    this.log(deleted ? `Deleted extension "${id}"` : `Extension "${id}" was not deleted`)

    return {deleted, id}
  }
}
