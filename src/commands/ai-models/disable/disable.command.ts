import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {disableContentGenerationModel} from '../ai-models.service.js'

export default class AIModelsDisable extends BaseCommandWithProfile<typeof AIModelsDisable> {
  static description = 'Disable an AI model on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force`,
  ]
  static flags = {
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    id: Flags.string({char: 'i', description: 'The id of the AI model to disable'}),
  }

  async run(): Promise<{enabled: boolean; id: string}> {
    const {hubId, token} = this.profile

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const confirmed = await this.confirm(`Are you sure you want to disable model "${id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const disabled = await this.withProgress('Disabling AI model...', () =>
      disableContentGenerationModel(token, hubId, id),
    )

    this.log(disabled ? `Disabled model "${id}"` : `Model "${id}" was not disabled`)

    return {enabled: !disabled, id}
  }
}
