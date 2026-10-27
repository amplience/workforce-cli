import {describe, expect, it} from 'vitest'

import {recordId} from './id-map.js'

describe('id-map', () => {
  it('records a source → target mapping', () => {
    const map = new Map<string, string>()
    recordId(map, 'src', 'tgt')
    expect(map.get('src')).toEqual('tgt')
  })

  it('is a no-op when the source id is undefined', () => {
    const map = new Map<string, string>()
    recordId(map, undefined, 'tgt')
    expect(map.size).toEqual(0)
  })

  it('is a no-op when the target id is undefined (e.g. a dry-run create)', () => {
    const map = new Map<string, string>()
    recordId(map, 'src')
    expect(map.size).toEqual(0)
  })
})
