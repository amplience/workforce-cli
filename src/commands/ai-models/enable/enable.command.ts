import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {enableContentGenerationModel} from '../ai-models.service.js'

export default class AIModelsEnable extends BaseCommandWithProfile<typeof AIModelsEnable> {
  static description = 'Enable an AI model on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the AI model to enable'}),
  }

  async run(): Promise<{enabled: boolean; id: string}> {
    const {hubId, token} = this.profile

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to enable model "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const enabled = await this.withProgress('Enabling AI model...', () =>
      enableContentGenerationModel(token, hubId, id),
    )

    this.log(enabled ? `Enabled model "${id}"` : `Model "${id}" was not enabled`)

    return {enabled, id}
  }
}
