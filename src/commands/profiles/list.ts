import {Command} from '@oclif/core'
import createTable from 'tty-table'

import {getDefaultProfile, listProfiles} from '../../lib/credentials.js'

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

    const defaultProfile = await getDefaultProfile()

    const table = createTable(
      [
        {align: 'left', value: 'Profile Name'},
        {align: 'left', value: 'Default'},
      ],
      profiles.map((name) => [
        {align: 'left', value: name},
        {align: 'center', value: name === defaultProfile ? '✔' : ''},
      ]),
    )

    this.log(table.render())

    return profiles
  }
}
