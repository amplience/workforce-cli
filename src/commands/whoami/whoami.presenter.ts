import type {ProfileWebhook} from '../../types/profiles.js'

import {renderKeyValueTable, renderTable} from '../../lib/table.js'

export type WhoamiWebhook = Omit<ProfileWebhook, 'secret'> & {name: string; url: null | string}

export type WhoamiResult = {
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
  webhooks: WhoamiWebhook[]
}

export function renderUser(result: WhoamiResult): string {
  return renderKeyValueTable('User', [
    ['Profile', result.profile],
    ['Name', result.user.name],
    ['Email', result.user.email],
    ['ID', result.user.id],
  ])
}

export function renderHub(hub: WhoamiResult['hub'], hubId: string | undefined): string {
  if (hub === null) {
    const rows: Array<[string, string]> = hubId === undefined ? [] : [['ID', hubId]]
    rows.push([
      'Status',
      hubId === undefined
        ? 'No hub assigned. Assign one with "workforce profiles set-hub".'
        : 'Hub assigned to this profile was not found.',
    ])
    return renderKeyValueTable('Hub', rows)
  }

  return renderKeyValueTable('Hub', [
    ['Name', hub.name],
    ['ID', hub.id],
    ['Organization', hub.organization.name],
    ['Organization ID', hub.organization.id],
  ])
}

export function renderWebhooks(webhooks: WhoamiResult['webhooks']): string {
  return renderTable(
    [
      {autoWidth: true, label: 'Webhook', neverDrop: true},
      {autoWidth: true, label: 'ID', neverDrop: true},
      {autoWidth: true, label: 'URL'},
      {align: 'right', label: 'Max concurrency'},
      {align: 'right', label: 'Limit per hour'},
    ],
    webhooks,
    (webhook) => [
      webhook.name,
      webhook.id,
      webhook.url ?? '',
      String(webhook.maxConcurrency),
      String(webhook.limitPerHour),
    ],
  )
}
