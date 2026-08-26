import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {deleteExtensionRelease} from './delete.service.js'

export default class ExtensionsReleasesDelete extends BaseCommandWithProfile<typeof ExtensionsReleasesDelete> {
  static description = 'Delete an extension release for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the extension release to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete release "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting extension release...', () =>
      deleteExtensionRelease(this.profile.token, id),
    )

    this.log(deleted ? `Deleted release "${id}"` : `Release "${id}" was not deleted`)

    return {deleted, id}
  }
}
