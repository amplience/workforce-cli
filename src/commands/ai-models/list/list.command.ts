import type {AIModel} from '../../../types/ai-models.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {fetchContentGenerationModels} from '../ai-models.service.js'
import {renderAIModels} from './list.presenter.js'

export default class AIModelsList extends BaseCommandWithProfile<typeof AIModelsList> {
  static description = 'List AI models available to the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --json`]

  async run(): Promise<AIModel[]> {
    const {hubId, token} = this.profile

    const models = await this.withProgress('Fetching AI models...', () => fetchContentGenerationModels(token, hubId))

    this.log(renderAIModels(models))

    return models
  }
}
