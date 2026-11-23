import {BaseCommand} from '../../../base-commands/base-command.js'
import {getDefaultProfile, listProfiles} from '../../../lib/credentials.js'
import {renderProfiles} from './list.presenter.js'

export default class ProfilesList extends BaseCommand {
  static description = 'List available profiles.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --json`]

  async run(): Promise<string[]> {
    await this.parse(ProfilesList)

    const profiles = await listProfiles()

    if (profiles.length === 0) {
      this.log('No profiles found. Add one with "workforce profiles add".')
      return profiles
    }

    const defaultProfile = await getDefaultProfile()
    this.log(renderProfiles(profiles, defaultProfile))

    return profiles
  }
}
