import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchBrands} from '../brands.service.js'
import {deleteBrand} from './delete.service.js'

export default class BrandsDelete extends BaseCommandWithProfile<typeof BrandsDelete> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description = 'Delete a brand on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --force`,
  ]
  static flags = {
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the brand to delete.'}),
  }
  static state = 'deprecated'

  async run(): Promise<{deleted: boolean; id: string}> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Brand ID'}),
      required: true,
    })

    const hubBrands = await this.withProgress('Checking brand...', () =>
      fetchBrands(this.profile.token, this.profile.hubId),
    )

    if (!hubBrands.some((brand) => brand.id === id)) {
      this.error(`Brand "${id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to delete brand "${id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const deleted = await this.withProgress('Deleting brand...', () => deleteBrand(this.profile.token, id))

    this.log(deleted ? `Deleted brand "${id}"` : `Brand "${id}" was not deleted`)

    return {deleted, id}
  }
}
