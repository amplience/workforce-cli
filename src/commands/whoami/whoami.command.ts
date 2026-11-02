import {Flags} from '@oclif/core'

import type {ProfileWebhook} from '../../types/profiles.js'

import {BaseCommand} from '../../base-commands/base-command.js'
import {ApiError} from '../../lib/api-error.js'
import {getDefaultProfile, getProfile} from '../../lib/credentials.js'
import {fetchWebhookListener} from '../webhooks/get/get.service.js'
import {renderHub, renderUser, renderWebhooks, type WhoamiResult, type WhoamiWebhook} from './whoami.presenter.js'
import {fetchHubsWithOrganizations, fetchViewer} from './whoami.service.js'

export default class Whoami extends BaseCommand<typeof Whoami> {
  static description = 'Show the user and hub for the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --with-webhooks`]
  static flags = {
    'with-webhooks': Flags.boolean({description: 'Also fetch and show the webhooks configured on the profile'}),
  }

  protected async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
      this.error('Authentication failed. Update your personal access token with "workforce profiles add".')
    }

    return super.catch(err)
  }

  async run(): Promise<WhoamiResult> {
    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    const user = await this.withProgress('Fetching user...', () => fetchViewer(profile.token))

    let hub: WhoamiResult['hub'] = null

    if (profile.hubId !== undefined) {
      const hubs = await this.withProgress('Fetching hubs...', () => fetchHubsWithOrganizations(profile.token))
      const hubMatch = hubs.find((candidate) => candidate.id === profile.hubId)

      if (hubMatch) {
        hub = {id: hubMatch.id, name: hubMatch.name, organization: hubMatch.organization}
      }
    }

    const webhooks = this.flags['with-webhooks'] ? await this.fetchProfileWebhooks(profile) : undefined

    const result: WhoamiResult = {hub, profile: profileName, user, ...(webhooks && {webhooks})}

    this.log(renderUser(result))
    this.log(renderHub(result.hub, profile.hubId))
    if (webhooks !== undefined && webhooks.length > 0) {
      this.log(renderWebhooks(webhooks))
    }

    return result
  }

  private fetchProfileWebhooks(profile: {hubId?: string; token: string; webhooks?: Record<string, ProfileWebhook>}): Promise<WhoamiWebhook[]> {
    return this.withProgress('Fetching webhooks...', () =>
      Promise.all(
        Object.entries(profile.webhooks ?? {}).map(async ([name, webhook]) => {
          const fetched = await fetchWebhookListener(profile.token, webhook.id)
          const listener = fetched?.cmsHub.id === profile.hubId ? fetched : undefined

          return {
            exists: listener !== undefined,
            id: webhook.id,
            limitPerHour: webhook.limitPerHour,
            name,
            security: listener?.security.type ?? null,
            url: listener?.url ?? null,
          }
        }),
      ),
    )
  }
}
