import {describe, expect, it} from 'vitest'

import type {WebhookListener} from '../../../types/webhooks.js'

import {renderWebhookListeners} from './list.presenter.js'

const hmacWebhook: WebhookListener = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  id: 'wh-1',
  label: 'Order created',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'HEX', header: 'X-Amplience-Signature', type: 'hmac'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://hooks.example.com/wh-1',
}

describe('renderWebhookListeners', () => {
  it('renders a table of webhooks', () => {
    const output = renderWebhookListeners([hmacWebhook])
    expect(output).toMatchInlineSnapshot(`
      "
        ┌─────────────┬───────────┬────┬───────────────┬────────────┬────────────┐
        │     ID      │   Label   │ Se │      URL      │  Created   │  Updated   │
        │             │           │ cu │               │            │            │
        │             │           │ ri │               │            │            │
        │             │           │ ty │               │            │            │
        ├─────────────┼───────────┼────┼───────────────┼────────────┼────────────┤
        │ wh-1        │ Order     │ HM │ https://hooks │ 2026-01-01 │ 2026-01-02 │
        │             │ created   │ AC │ .example.com/ │ T00:00:00. │ T00:00:00. │
        │             │           │    │ wh-1          │ 000Z       │ 000Z       │
        └─────────────┴───────────┴────┴───────────────┴────────────┴────────────┘"
    `)
  })

  it('reports when there are no webhooks', () => {
    const output = renderWebhookListeners([])
    expect(output).toEqual('No webhooks found.')
  })
})
