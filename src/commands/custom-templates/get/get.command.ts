import {Flags} from '@oclif/core'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {renderCustomTemplate} from './get.presenter.js'
import {fetchCustomTemplate} from './get.service.js'

export default class CustomTemplatesGet extends BaseCommandWithProfile<typeof CustomTemplatesGet> {
  static description = 'Get a custom template by id on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --json > template.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the custom template to fetch.'}),
  }

  async run(): Promise<CustomTemplate> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Custom template ID'}),
      required: true,
    })

    const template = await this.withProgress('Fetching custom template...', () =>
      fetchCustomTemplate(this.profile.token, id),
    )

    if (template === undefined) {
      this.error(
        `No custom template found with id "${id}". Run "workforce custom-templates list" to see available template IDs.`,
      )
    }

    this.log(renderCustomTemplate(template))

    return template
  }
}
