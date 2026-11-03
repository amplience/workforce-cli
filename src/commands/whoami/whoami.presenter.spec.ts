import {describe, expect, it} from 'vitest'

import {renderHub, renderUser, renderWebhooks, renderWebhookSummary, type WhoamiResult} from './whoami.presenter.js'

const result: WhoamiResult = {
  hub: {
    id: 'hub-id-001',
    name: 'Production Hub',
    organization: {id: 'org-id-001', name: 'Acme Corp'},
  },
  profile: 'prod',
  user: {email: 'user@example.com', id: 'user-id-001', name: 'Alice Smith'},
  webhooks: [],
}

describe('whoami presenter', () => {
  describe('renderWebhookSummary', () => {
    it('reports the number of webhooks with a hint to use --all', () => {
      expect(renderWebhookSummary(3)).toContain('3 webhooks are configured in this profile. Use --all')
      expect(renderWebhookSummary(1)).toContain('1 webhook is configured')
    })
  })

  describe('renderUser', () => {
    it('renders a key-value table of the user and profile', () => {
      expect(renderUser(result)).toMatchInlineSnapshot(`
      "
        ┌─────────┬──────────────────┐
        │  User   │                  │
        ├─────────┼──────────────────┤
        │ Profile │ prod             │
        ├─────────┼──────────────────┤
        │ Name    │ Alice Smith      │
        ├─────────┼──────────────────┤
        │ Email   │ user@example.com │
        ├─────────┼──────────────────┤
        │ ID      │ user-id-001      │
        └─────────┴──────────────────┘"
    `)
    })
  })

  describe('renderHub', () => {
    it('renders a key-value table of the hub', () => {
      expect(renderHub(result.hub, 'hub-id-001')).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬────────────────┐
        │       Hub       │                │
        ├─────────────────┼────────────────┤
        │ Name            │ Production Hub │
        ├─────────────────┼────────────────┤
        │ ID              │ hub-id-001     │
        ├─────────────────┼────────────────┤
        │ Organization    │ Acme Corp      │
        ├─────────────────┼────────────────┤
        │ Organization ID │ org-id-001     │
        └─────────────────┴────────────────┘"
    `)
    })

    it('returns a message when no hub is configured', () => {
      // eslint-disable-next-line unicorn/no-useless-undefined
      expect(renderHub(null, undefined)).toMatchInlineSnapshot(`
        "
          ┌────────┬────────────────────────────────────────────────────────────────┐
          │  Hub   │                                                                │
          ├────────┼────────────────────────────────────────────────────────────────┤
          │ Status │ No hub assigned. Assign one with "workforce profiles set-hub". │
          └────────┴────────────────────────────────────────────────────────────────┘"
      `)
    })

    it('returns a message when the configured hub was not found', () => {
      expect(renderHub(null, 'hub-id-missing')).toMatchInlineSnapshot(`
        "
          ┌────────┬─────────────────────────────────────────────┐
          │  Hub   │                                             │
          ├────────┼─────────────────────────────────────────────┤
          │ ID     │ hub-id-missing                              │
          ├────────┼─────────────────────────────────────────────┤
          │ Status │ Hub assigned to this profile was not found. │
          └────────┴─────────────────────────────────────────────┘"
      `)
    })
  })

  describe('renderWebhooks', () => {
    it('renders non-secret webhook fields', () => {
      const output = renderWebhooks([
        {
          exists: true,
          id: 'webhook-id-001',
          limitPerHour: 100,
          name: 'orders',
          security: 'hmac',
          url: 'https://hooks.example.com/orders',
        },
      ])
      expect(output).toMatchInlineSnapshot(`
        "
          ┌─────────┬────────────────┬──────────────────────────────────┬──────────┐
          │ Webhook │       ID       │               URL                │ Security │
          ├─────────┼────────────────┼──────────────────────────────────┼──────────┤
          │ orders  │ webhook-id-001 │ https://hooks.example.com/orders │ HMAC     │
          └─────────┴────────────────┴──────────────────────────────────┴──────────┘"
      `)
    })

    it('warns when a profile webhook does not exist on the hub', () => {
      const output = renderWebhooks([
        {
          exists: false,
          id: 'webhook-id-002',
          limitPerHour: 100,
          name: 'missing',
          security: null,
          url: null,
        },
      ])
      expect(output).toMatchInlineSnapshot(`
        "
          ┌─────────┬────────────────┬─────────────────────────────────────────────────┐
          │ Webhook │       ID       │                       URL                       │
          ├─────────┼────────────────┼─────────────────────────────────────────────────┤
          │ missing │ webhook-id-002 │ WARNING: exists in the profile but not on the   │
          │         │                │ hub                                             │
          └─────────┴────────────────┴─────────────────────────────────────────────────┘"
      `)
    })
  })
})
