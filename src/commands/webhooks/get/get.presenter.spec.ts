import {describe, expect, it} from 'vitest'

import type {WebhookListener} from '../../../types/webhooks.js'

import {renderWebhookListener} from './get.presenter.js'

const hmacWebhook: WebhookListener = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  id: 'wh-1',
  label: 'My webhook',
  organization: {id: 'org-1'},
  schema: '{"type":"object"}',
  security: {algorithm: 'SHA256', digestPrefix: null, encoding: 'HEX', header: 'X-Amplience-Signature', type: 'hmac'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://hooks.example.com/wh-1',
}

const noneWebhook: WebhookListener = {
  ...hmacWebhook,
  id: 'wh-2',
  security: {type: 'none'},
}

describe('renderWebhookListener', () => {
  it('renders a key-value table for an HMAC-secured webhook', () => {
    const output = renderWebhookListener(hmacWebhook)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌──────────────┬────────────────────────────────────────────────────────────┐
        │   Webhook    │                                                            │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ ID           │ wh-1                                                       │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Label        │ My webhook                                                 │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Schema       │ {"type":"object"}                                          │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Security     │ HMAC (header: X-Amplience-Signature, algorithm: SHA256,    │
        │              │ encoding: HEX)                                             │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ URL          │ https://hooks.example.com/wh-1                             │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Hub          │ hub-123                                                    │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Organization │ org-1                                                      │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Created      │ 2024-01-01T00:00:00Z                                       │
        ├──────────────┼────────────────────────────────────────────────────────────┤
        │ Updated      │ 2024-01-02T00:00:00Z                                       │
        └──────────────┴────────────────────────────────────────────────────────────┘"
    `)
  })

  it('renders a key-value table for an unauthenticated webhook', () => {
    const output = renderWebhookListener(noneWebhook)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌──────────────┬────────────────────────────────┐
        │   Webhook    │                                │
        ├──────────────┼────────────────────────────────┤
        │ ID           │ wh-2                           │
        ├──────────────┼────────────────────────────────┤
        │ Label        │ My webhook                     │
        ├──────────────┼────────────────────────────────┤
        │ Schema       │ {"type":"object"}              │
        ├──────────────┼────────────────────────────────┤
        │ Security     │ None                           │
        ├──────────────┼────────────────────────────────┤
        │ URL          │ https://hooks.example.com/wh-1 │
        ├──────────────┼────────────────────────────────┤
        │ Hub          │ hub-123                        │
        ├──────────────┼────────────────────────────────┤
        │ Organization │ org-1                          │
        ├──────────────┼────────────────────────────────┤
        │ Created      │ 2024-01-01T00:00:00Z           │
        ├──────────────┼────────────────────────────────┤
        │ Updated      │ 2024-01-02T00:00:00Z           │
        └──────────────┴────────────────────────────────┘"
    `)
  })
})
