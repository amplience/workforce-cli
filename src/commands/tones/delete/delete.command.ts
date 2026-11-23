import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchAllContentGenerationTones} from '../tones.service.js'
import {deleteContentGenerationTone} from './delete.service.js'

export default class TonesDelete extends BaseCommandWithProfile<typeof TonesDelete> {
  static deprecationOptions = {
    message: '⚠️ Tones commands are deprecated and will be removed in a future release.',
  }
  static description = 'Delete a tone of voice on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the tone of voice to delete.'}),
  }
  static state = 'deprecated'

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Tone ID'}),
      required: true,
    })

    const hubTones = await this.withProgress('Checking tone of voice...', () =>
      fetchAllContentGenerationTones(this.profile.token, this.profile.hubId),
    )

    if (!hubTones.some((tone) => tone.id === id)) {
      this.error(`Tone of voice "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete tone "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting tone of voice...', () =>
      deleteContentGenerationTone(this.profile.token, id),
    )

    this.log(deleted ? `Deleted tone "${id}"` : `Tone "${id}" was not deleted`)

    return {deleted, id}
  }
}
