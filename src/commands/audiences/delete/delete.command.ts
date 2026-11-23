import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchAllAudiences} from '../audiences.service.js'
import {deleteAudience} from './delete.service.js'

export default class AudiencesDelete extends BaseCommandWithProfile<typeof AudiencesDelete> {
  static deprecationOptions = {
    message: '⚠️ Audiences commands are deprecated and will be removed in a future release.',
  }
  static description = 'Delete an audience on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the audience to delete.'}),
  }
  static state = 'deprecated'

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Audience ID'}),
      required: true,
    })

    const hubAudiences = await this.withProgress('Checking audience...', () =>
      fetchAllAudiences(this.profile.token, this.profile.hubId),
    )

    if (!hubAudiences.some((audience) => audience.id === id)) {
      this.error(`Audience "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete audience "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting audience...', () => deleteAudience(this.profile.token, id))

    this.log(deleted ? `Deleted audience "${id}"` : `Audience "${id}" was not deleted`)

    return {deleted, id}
  }
}
