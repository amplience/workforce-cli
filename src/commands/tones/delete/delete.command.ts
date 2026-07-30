import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {deleteContentGenerationTone} from './delete.service.js'

export default class TonesDelete extends BaseCommandWithProfile<typeof TonesDelete> {
  static description = 'Delete a tone of voice for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the tone of voice to delete'}),
  }

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to delete tone "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const deleted = await this.withProgress('Deleting tone of voice...', () =>
      deleteContentGenerationTone(this.profile.token, id),
    )

    this.log(deleted ? `Deleted tone "${id}"` : `Tone "${id}" was not deleted`)

    return {deleted, id}
  }
}
