import {describe, expect, it} from 'vitest'

import {buildSecretPlaceholder, isSecretPlaceholder} from './secret-placeholder.js'

// A literal backslash, built from a char code rather than a `'\\'` literal, to keep expected
// values readable without `unicorn/prefer-string-raw` flagging escape sequences.
const BACKSLASH = String.fromCodePoint(92)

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

    it('escapes colons in a segment so they cannot be mistaken for the delimiter', () => {
      expect(buildSecretPlaceholder('WEBHOOKS', 'My: Webhook', 'SECRET')).toBe(
        `{{WORKFORCE_CLI:WEBHOOKS:My${BACKSLASH}: Webhook:SECRET}}`,
      )
    })

    it('escapes a literal backslash so an escaped colon cannot be forged', () => {
      expect(buildSecretPlaceholder('WEBHOOKS', `My${BACKSLASH}: Webhook`, 'SECRET')).toBe(
        `{{WORKFORCE_CLI:WEBHOOKS:My${BACKSLASH.repeat(3)}: Webhook:SECRET}}`,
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
})
