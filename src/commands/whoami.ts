import {Command} from '@oclif/core'
import createTable from 'tty-table'

import {getDefaultProfile, getProfile} from '../lib/credentials.js'
import {fetchHubsWithOrganizations, fetchViewer} from '../lib/hubs.js'

function renderTable(title: string, rows: Array<[string, string]>): string {
  const table = createTable(
    [
      {align: 'left', value: title},
      {align: 'left', value: ''},
    ],
    rows.map(([label, value]) => [
      {align: 'left', value: label},
      {align: 'left', value},
    ]),
  )

  return table.render()
}

type WhoamiResult = {
  hub: null | {
    id: string
    name: string
    organization: {
      id: string
      name: string
    }
  }
  profile: string
  user: {
    email: string
    id: string
    name: string
  }
}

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

    this.log(
      renderTable('User', [
        ['Profile', profileName],
        ['Name', user.name],
        ['Email', user.email],
        ['ID', user.id],
      ]),
    )

    if (hub === null) {
      this.log(
        profile.hubId === undefined
          ? 'No hub is assigned to this profile. Assign one with "workforce profiles set-hub".'
          : `Hub "${profile.hubId}" assigned to this profile was not found.`,
      )
    } else {
      this.log(
        renderTable('Hub', [
          ['Name', hub.name],
          ['ID', hub.id],
          ['Organization', hub.organization.name],
          ['Organization ID', hub.organization.id],
        ]),
      )
    }

    return result
  }
}
