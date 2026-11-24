import type {ExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {fetchExtensionInstances} from '../instances.service.js'
import {renderExtensionInstances} from './list.presenter.js'

export default class ExtensionsInstancesList extends BaseCommandWithProfile<typeof ExtensionsInstancesList> {
  static description = 'List extension instances on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --json`]

  async run(): Promise<ExtensionInstance[]> {
    const {hubId, token} = this.profile

    const instances = await fetchExtensionInstances(token, hubId)

    this.log(renderExtensionInstances(instances))

    return instances
  }
}
