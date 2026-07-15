import {Command} from '@oclif/core'

import {getApiErrorMessage} from '../../lib/api-error.js'
import {getDefaultProfile, getProfile} from '../../lib/credentials.js'
import {ApiError} from '../../lib/graphql.js'
import {renderHub, renderUser, type WhoamiResult} from './whoami.presenter.js'
import {fetchHubsWithOrganizations, fetchViewer} from './whoami.service.js'

export default class Whoami extends Command {
  static description = 'Show the user and hub for the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`]

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
      this.error('Authentication failed. Update your personal access token with "workforce profiles add".')
    }

    const friendlyMessage = getApiErrorMessage(err)
    if (friendlyMessage !== null) {
      this.error(friendlyMessage)
    }

    return super.catch(err)
  }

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
      const hubMatch = hubs.find((candidate) => candidate.id === profile.hubId)

      if (hubMatch) {
        hub = {id: hubMatch.id, name: hubMatch.name, organization: hubMatch.organization}
      }
    }

    const result: WhoamiResult = {hub, profile: profileName, user}

    this.log(renderUser(result))
    this.log(renderHub(result.hub, profile.hubId))

    return result
  }
}
