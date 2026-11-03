import {describe, expect, it} from 'vitest'

import type {HmacSecurity} from './webhook-signature.js'

import {signBody} from './webhook-signature.js'

const body = '{"a":1}'

const security = (overrides: Partial<HmacSecurity> = {}): HmacSecurity => ({
  algorithm: 'SHA256',
  digestPrefix: null,
  encoding: 'HEX',
  header: 'X-Hub-Signature-256',
  type: 'hmac',
  ...overrides,
})

describe('signBody', () => {
  it('signs with the configured header', () => {
    expect(signBody(body, 'secret', security({header: 'x-custom'})).header).toBe('x-custom')
  })

  it('prefixes a hex digest with the lowercased algorithm when there is no digest prefix', () => {
    expect(signBody(body, 'secret', security()).value).toBe(
      'sha256=aa9e2e3575f5d7098b6caccd790888c36d5fdb63342a73bada2d6a51747a8494',
    )
  })

  it('prefixes a base64 digest with the lowercased algorithm when there is no digest prefix', () => {
    expect(signBody(body, 'secret', security({encoding: 'BASE64'})).value).toBe(
      'sha256=qp4uNXX11wmLbKzNeQiIw21f22M0KnO62i1qUXR6hJQ=',
    )
  })

  it('signs and prefixes using the configured algorithm', () => {
    expect(signBody(body, 'secret', security({algorithm: 'SHA1'})).value).toBe(
      'sha1=f8446672f033e4b2beafc5ca3a71eafcd2cafb6e',
    )
  })

  it('uses the configured digest prefix, instead of the algorithm', () => {
    expect(signBody(body, 'secret', security({digestPrefix: 'custom-prefix'})).value).toBe(
      'custom-prefixaa9e2e3575f5d7098b6caccd790888c36d5fdb63342a73bada2d6a51747a8494',
    )
  })

  it('falls back to the algorithm when the digest prefix is empty', () => {
    expect(signBody(body, 'secret', security({digestPrefix: null})).value).toBe(
      'sha256=aa9e2e3575f5d7098b6caccd790888c36d5fdb63342a73bada2d6a51747a8494',
    )
  })
})
