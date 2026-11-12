import {describe, expect, it} from 'vitest'

import {buildSecretPlaceholder, findSecretPlaceholders, isSecretPlaceholder} from './secret-placeholder.js'

describe('secret-placeholder', () => {
  describe('buildSecretPlaceholder', () => {
    it('builds a placeholder scoped by entity and segments', () => {
      expect(buildSecretPlaceholder('WEBHOOKS', 'My Webhook', 'SECRET')).toBe(
        '{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}',
      )
    })

    it('joins every segment with the entity', () => {
      expect(
        buildSecretPlaceholder('EXTENSIONS', 'Amplience Dynamic Content', 'v1.0.0', 'DC (V1.0.0)', 'PAT_TOKEN'),
      ).toBe('{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:DC (V1.0.0):PAT_TOKEN}}')
    })

    it('percent-encodes colons in a segment so they cannot be mistaken for the delimiter', () => {
      expect(buildSecretPlaceholder('WEBHOOKS', 'My: Webhook', 'SECRET')).toBe(
        '{{WORKFORCE_CLI:WEBHOOKS:My%3A Webhook:SECRET}}',
      )
    })

    it('percent-encodes a literal percent sign so an encoded colon cannot be forged', () => {
      expect(buildSecretPlaceholder('WEBHOOKS', 'My%3A Webhook', 'SECRET')).toBe(
        '{{WORKFORCE_CLI:WEBHOOKS:My%253A Webhook:SECRET}}',
      )
    })
  })

  describe('isSecretPlaceholder', () => {
    it('returns true for a placeholder with a matching entity', () => {
      expect(isSecretPlaceholder('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}', 'WEBHOOKS')).toBe(true)
    })

    it('returns false for a placeholder of a different entity', () => {
      expect(isSecretPlaceholder('{{WORKFORCE_CLI:EXTENSIONS:Ext:Rel:Inst:KEY}}', 'WEBHOOKS')).toBe(false)
    })

    it('returns true for any entity when none is given', () => {
      expect(isSecretPlaceholder('{{WORKFORCE_CLI:EXTENSIONS:Ext:Rel:Inst:KEY}}')).toBe(true)
    })

    it('returns false for a real secret', () => {
      expect(isSecretPlaceholder('my-real-secret', 'WEBHOOKS')).toBe(false)
    })

    it('returns false when the string only starts with the prefix but has no closing braces', () => {
      expect(isSecretPlaceholder('{{WORKFORCE_CLI:WEBHOOKS:My Webhook', 'WEBHOOKS')).toBe(false)
    })

    it('returns false for an empty string', () => {
      expect(isSecretPlaceholder('')).toBe(false)
    })
  })

  describe('findSecretPlaceholders', () => {
    it('returns an empty set when there are no placeholders', () => {
      expect(findSecretPlaceholders('{"a":"real-value"}')).toEqual(new Set())
    })

    it('finds a single placeholder embedded in other text', () => {
      expect(findSecretPlaceholders('{"secret":"{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}"}')).toEqual(
        new Set(['{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}']),
      )
    })

    it('finds a placeholder whose label contains a single closing brace', () => {
      const placeholder = '{{WORKFORCE_CLI:EXTENSIONS:Ext:v1:My } Instance:API_KEY}}'

      expect(findSecretPlaceholders(`{"k":"${placeholder}"}`)).toEqual(new Set([placeholder]))
    })

    it('finds every distinct placeholder without duplicates', () => {
      const contents = [
        '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}',
        '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}',
        '{{WORKFORCE_CLI:EXTENSIONS:Ext:Rel:Inst:KEY}}',
      ].join(' ')

      expect(findSecretPlaceholders(contents)).toEqual(
        new Set(['{{WORKFORCE_CLI:EXTENSIONS:Ext:Rel:Inst:KEY}}', '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}']),
      )
    })
  })
})
