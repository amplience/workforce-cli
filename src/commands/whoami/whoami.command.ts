import {Flags} from '@oclif/core'

import type {ProfileWebhook} from '../../types/profiles.js'

import {BaseCommand} from '../../base-commands/base-command.js'
import {ApiError} from '../../lib/api-error.js'
import {getDefaultProfile, getProfile} from '../../lib/credentials.js'
import {fetchAllWebhookListeners} from '../webhooks/webhooks.service.js'
import {
  renderHub,
  renderUser,
  renderWebhooks,
  renderWebhookSummary,
  type WhoamiResult,
  type WhoamiWebhook,
} from './whoami.presenter.js'
import {fetchHubsWithOrganizations, fetchViewer} from './whoami.service.js'

export default class Whoami extends BaseCommand<typeof Whoami> {
  static description = 'Show the user and hub for the default profile.'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %>`, `<%= config.bin %> <%= command.id %> --all`]
  static flags = {
    all: Flags.boolean({description: 'Also fetch and show the webhooks configured on the profile.'}),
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

    const webhooks = this.flags.all ? await this.fetchProfileWebhooks(profile) : undefined

    const result: WhoamiResult = {hub, profile: profileName, user, ...(webhooks && {webhooks})}

    this.log(renderUser(result))
    this.log(renderHub(result.hub, profile.hubId))
    if (webhooks === undefined) {
      const configuredCount = Object.keys(profile.webhooks ?? {}).length
      if (configuredCount > 0) {
        this.log(renderWebhookSummary(configuredCount))
      }
    } else if (webhooks.length > 0) {
      this.log(renderWebhooks(webhooks))
    }

    return result
  }

  private fetchProfileWebhooks(profile: {
    hubId?: string
    token: string
    webhooks?: Record<string, ProfileWebhook>
  }): Promise<WhoamiWebhook[]> {
    const profileWebhooks = Object.entries(profile.webhooks ?? {})

    return this.withProgress('Fetching webhooks...', async () => {
      const listeners =
        profile.hubId === undefined || profileWebhooks.length === 0
          ? []
          : await fetchAllWebhookListeners(profile.token, profile.hubId)
      const listenersById = new Map(listeners.map((listener) => [listener.id, listener]))

      return profileWebhooks.map(([name, webhook]) => {
        const listener = listenersById.get(webhook.id)

        return {
          exists: listener !== undefined,
          id: webhook.id,
          limitPerHour: webhook.limitPerHour,
          name,
          security: listener?.security.type ?? null,
          url: listener?.url ?? null,
        }
      })
    })
  }
}
