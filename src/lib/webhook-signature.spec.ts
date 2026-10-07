import {describe, expect, it} from 'vitest'

import {signBody} from './webhook-signature.js'

const body = '{"a":1}'

describe('signBody', () => {
  it('signs with HMAC-SHA256 as base64', () => {
    expect(
      signBody(body, 'secret', {
        algorithm: 'SHA256',
        digestPrefix: null,
        encoding: 'BASE64',
        header: 'x-sig',
        type: 'hmac',
      }),
    ).toEqual({header: 'x-sig', value: 'qp4uNXX11wmLbKzNeQiIw21f22M0KnO62i1qUXR6hJQ='})
  })

  it('honours the configured algorithm, encoding and digest prefix', () => {
    expect(
      signBody(body, 'secret', {
        algorithm: 'SHA1',
        digestPrefix: 'sha1=',
        encoding: 'HEX',
        header: 'x-hub',
        type: 'hmac',
      }),
    ).toEqual({header: 'x-hub', value: 'sha1=f8446672f033e4b2beafc5ca3a71eafcd2cafb6e'})
  })
})
