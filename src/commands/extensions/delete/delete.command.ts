import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchExtension} from '../get/get.service.js'
import {deleteExtension} from './delete.service.js'

export default class ExtensionsDelete extends BaseCommandWithProfile<typeof ExtensionsDelete> {
  static description = 'Delete an extension on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uOjMwYzkyMTBm --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the extension to delete.'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension ID'}),
      required: true,
    })

    const ownerHubId = await this.withProgress('Checking extension...', async () => {
      const entity = await fetchExtension(this.profile.token, id)
      return entity?.cmsHub.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Extension "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete extension "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting extension...', () => deleteExtension(this.profile.token, id))

    this.log(deleted ? `Deleted extension "${id}"` : `Extension "${id}" was not deleted`)

    return {deleted, id}
  }
}
