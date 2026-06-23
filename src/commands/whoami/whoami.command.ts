import {Command} from '@oclif/core'

import {getDefaultProfile, getProfile} from '../../lib/credentials.js'
import {renderHub, renderUser, type WhoamiResult} from './whoami.presenter.js'
import {fetchHubsWithOrganizations, fetchViewer} from './whoami.service.js'

export default class Whoami extends Command {
  static description = 'Show the user and hub for the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`]

  async run(): Promise<WhoamiResult> {
    await this.parse(Whoami)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    const user = await fetchViewer(profile.token)

    let hub: WhoamiResult['hub'] = null

    if (profile.hubId !== undefined) {
      const hubs = await fetchHubsWithOrganizations(profile.token)
      const match = hubs.find((candidate) => candidate.id === profile.hubId)

      if (match === undefined) {
        this.warn(`Hub "${profile.hubId}" assigned to profile "${profileName}" was not found.`)
      } else {
        hub = {id: match.id, name: match.name, organization: match.organization}
      }
    }

    const result: WhoamiResult = {hub, profile: profileName, user}

    this.log(renderUser(result))
    this.log(renderHub(result.hub, profile.hubId))

    return result
  }
}
