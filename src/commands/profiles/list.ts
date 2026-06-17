import {Command} from '@oclif/core'
import createTable from 'tty-table'

import {listProfiles} from '../../lib/credentials.js'

export default class ProfilesList extends Command {
  static description = 'List available profiles'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`]

  async run(): Promise<string[]> {
    await this.parse(ProfilesList)

    const profiles = await listProfiles()

    if (profiles.length === 0) {
      this.log('No profiles found. Add one with "workforce profiles add".')
      return profiles
    }

    const table = createTable(
      [{align: 'left', value: 'Profile Name'}],
      profiles.map((name) => [{align: 'left', value: name}]),
    )

    this.log(table.render())

    return profiles
  }
}
