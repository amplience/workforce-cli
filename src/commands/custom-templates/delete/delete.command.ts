import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchCustomTemplate} from '../get/get.service.js'
import {deleteCustomTemplate} from './delete.service.js'

export default class CustomTemplatesDelete extends BaseCommandWithProfile<typeof CustomTemplatesDelete> {
  static description = 'Delete a custom template on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3 --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the custom template to delete.'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Custom template ID'}),
      required: true,
    })

    const ownerHubId = await this.withProgress('Checking custom template...', async () => {
      const entity = await fetchCustomTemplate(this.profile.token, id)
      return entity?.cmsHub?.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Custom template "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete custom template "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting custom template...', () =>
      deleteCustomTemplate(this.profile.token, id),
    )

    this.log(deleted ? `Deleted custom template "${id}"` : `Custom template "${id}" was not deleted`)

    return {deleted, id}
  }
}
