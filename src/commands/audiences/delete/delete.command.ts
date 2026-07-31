import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {deleteAudience} from './delete.service.js'

export default class AudiencesDelete extends BaseCommandWithProfile<typeof AudiencesDelete> {
  static description = 'Delete an audience for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the audience to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete audience "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting audience...', () => deleteAudience(this.profile.token, id))

    this.log(deleted ? `Deleted audience "${id}"` : `Audience "${id}" was not deleted`)

    return {deleted, id}
  }
}
