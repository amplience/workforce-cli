import type {CustomTemplate} from '../../../types/custom-templates.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {fetchCustomTemplates} from '../custom-templates.service.js'
import {renderCustomTemplates} from './list.presenter.js'

export default class CustomTemplatesList extends BaseCommandWithProfile<typeof CustomTemplatesList> {
  static description = 'List custom templates on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --json`]

  async run(): Promise<CustomTemplate[]> {
    const {hubId, token} = this.profile

    const templates = await this.withProgress('Fetching custom templates...', () => fetchCustomTemplates(token, hubId))

    this.log(renderCustomTemplates(templates, hubId))

    return templates
  }
}
