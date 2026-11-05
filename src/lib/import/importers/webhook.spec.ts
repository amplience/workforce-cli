import {describe, expect, it} from 'vitest'

import type {WebhookListener} from '../../../types/webhooks.js'

import {buildSecretPlaceholder} from '../../secret-placeholder.js'
import {buildExistingIndex} from '../engine.js'
import {noopTransport} from './importer-test-utils.js'
import {createWebhookImporter, isMissingWebhookSecret, type WebhookImportItem} from './webhook.js'

const hmacItem = (secret?: string): WebhookImportItem => ({
  label: 'W',
  schema: 'schema-1',
  security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret, type: 'hmac'},
})

const emptyIndex = () => buildExistingIndex<WebhookListener>([], (w) => w.label)

describe('webhook importer', () => {
  it('reports a missing or placeholder hmac secret, but not a real secret or no security', () => {
    expect(isMissingWebhookSecret(hmacItem())).toEqual(true)
    expect(isMissingWebhookSecret(hmacItem(buildSecretPlaceholder('WEBHOOKS', 'W', 'SECRET')))).toEqual(true)
    expect(isMissingWebhookSecret(hmacItem('s3cret'))).toEqual(false)
    expect(isMissingWebhookSecret({label: 'W', schema: 's', security: {type: 'none'}})).toEqual(false)
  })

  it('maps a "none" security webhook into the create payload', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({label: 'W', schema: 'schema-1', security: {type: 'none'}})

    expect(input).toMatchObject({
      cmsHubId: 'hub-1',
      label: 'W',
      schema: 'schema-1',
      security: {type: 'none'},
    })
  })

  it('maps an hmac webhook with a real secret into the create payload', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate(hmacItem('real-secret'))

    expect(input).toMatchObject({
      security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret: 'real-secret', type: 'hmac'},
    })
  })

  it('throws building the create payload when the hmac secret is still the export placeholder', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const placeholder = buildSecretPlaceholder('WEBHOOKS', 'W', 'SECRET')

    expect(() => def.buildCreate(hmacItem(placeholder))).toThrow(
      /HMAC secret is missing or still the export placeholder/,
    )
  })

  it('omits the secret from the update payload when it is still the export placeholder, leaving it untouched', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'wh-target', label: 'W'} as WebhookListener
    const placeholder = buildSecretPlaceholder('WEBHOOKS', 'W', 'SECRET')

    const input = def.buildUpdate(hmacItem(placeholder), existing)

    expect(input.security).not.toHaveProperty('secret')
  })

  it('includes a real secret in the update payload', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'wh-target', label: 'W'} as WebhookListener

    const input = def.buildUpdate(hmacItem('real-secret'), existing)

    expect(input.security).toMatchObject({secret: 'real-secret'})
  })

  it('skips an hmac webhook whose secret is still the export placeholder', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const placeholder = buildSecretPlaceholder('WEBHOOKS', 'W', 'SECRET')

    const decision = def.decide!(hmacItem(placeholder), undefined, emptyIndex(), false)

    expect(decision).toMatchObject({kind: 'skip', reason: expect.stringContaining('placeholder HMAC secret')})
  })

  it('matches an existing webhook in resolve-only mode even when the secret is a placeholder', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'wh-target', label: 'W'} as WebhookListener
    const placeholder = buildSecretPlaceholder('WEBHOOKS', 'W', 'SECRET')

    const decision = def.decide!(hmacItem(placeholder), existing, emptyIndex(), true)

    expect(decision).toEqual({existing, kind: 'update'})
  })

  it('decides to create when no existing webhook matches and the secret is usable', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])

    expect(def.decide!(hmacItem('real-secret'), undefined, emptyIndex(), false)).toEqual({kind: 'create'})
  })

  it('decides to update when an existing webhook matches and the secret is usable', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'wh-target', label: 'W'} as WebhookListener

    expect(def.decide!(hmacItem('real-secret'), existing, emptyIndex(), false)).toEqual({existing, kind: 'update'})
  })

  it('matches existing webhooks by label', () => {
    const def = createWebhookImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'wh-target', label: 'W'} as WebhookListener

    expect(def.matchKey(hmacItem('real-secret'))).toEqual('W')
    expect(def.existingKey(existing)).toEqual('W')
  })
})
