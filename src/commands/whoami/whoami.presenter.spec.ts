import {describe, expect, it} from 'vitest'

import {renderHub, renderUser, renderWebhooks, type WhoamiResult} from './whoami.presenter.js'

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
          id: 'webhook-id-001',
          limitPerHour: 100,
          maxConcurrency: 10,
          name: 'orders',
          url: 'https://hooks.example.com/orders',
        },
      ])
      expect(output).toMatchInlineSnapshot(`
        "
          ┌─────────┬────────────────┬──────────────────────────────────┐
          │ Webhook │       ID       │               URL                │
          ├─────────┼────────────────┼──────────────────────────────────┤
          │ orders  │ webhook-id-001 │ https://hooks.example.com/orders │
          └─────────┴────────────────┴──────────────────────────────────┘"
      `)
    })
  })
})
