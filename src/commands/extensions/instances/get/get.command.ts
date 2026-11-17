import {Flags} from '@oclif/core'

import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtensionInstanceForExport} from '../export/export.service.js'
import {renderExtensionInstance} from './get.presenter.js'

export default class ExtensionsInstancesGet extends BaseCommandWithProfile<typeof ExtensionsInstancesGet> {
  static description = 'Get an extension instance by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg==`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --json > instance.json`,
  ]
  static flags = {
    id: Flags.string({description: 'The id of the extension instance to fetch'}),
  }

  async run(): Promise<ExportedExtensionInstance> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension instance ID'}),
      required: true,
    })

    const instance = await this.withProgress('Fetching extension instance...', () =>
      fetchExtensionInstanceForExport(this.profile.token, id),
    )

    if (instance === undefined) {
      this.error(`No extension instance found with id "${id}"`)
    }

    this.log(renderExtensionInstance(instance))

    return instance
  }
}
