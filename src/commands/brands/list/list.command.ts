import type {Brand} from '../../../types/brands.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {fetchBrands} from '../brands.service.js'
import {renderBrands} from './list.presenter.js'

export default class BrandsList extends BaseCommandWithProfile<typeof BrandsList> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description = 'List brands on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --json`]
  static state = 'deprecated'

  async run(): Promise<Brand[]> {
    const {hubId, token} = this.profile

    const brands = await this.withProgress('Fetching brands...', () => fetchBrands(token, hubId))

    this.log(renderBrands(brands))

    return brands
  }
}
