import {describe, expect, it} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import {noopTransport} from './importer-test-utils.js'
import {createToneImporter, toToneItem} from './tone.js'

describe('tone importer', () => {
  it('maps an import item into the create payload', () => {
    const def = createToneImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({description: 'desc', label: 'T'})

    expect(input).toMatchObject({cmsHubId: 'hub-1', description: 'desc', label: 'T'})
  })

  it('defaults a missing description to an empty string in the create payload', () => {
    const def = createToneImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({label: 'T'})

    expect(input).toMatchObject({description: ''})
  })

  it('maps an import item into the update payload, using the existing id', () => {
    const def = createToneImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'tone-target', label: 'T'} as Tone
    const input = def.buildUpdate({description: 'desc', label: 'T'}, existing)

    expect(input).toMatchObject({description: 'desc', id: 'tone-target', label: 'T'})
  })

  it('matches existing tones by label', () => {
    const def = createToneImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'tone-target', label: 'T'} as Tone

    expect(def.matchKey({label: 'T'})).toEqual('T')
    expect(def.existingKey(existing)).toEqual('T')
  })

  it('parses a valid tone', () => {
    const item = toToneItem({description: 'desc', id: 'tone-1', label: 'T'}, 'line 1')

    expect(item).toEqual({description: 'desc', id: 'tone-1', label: 'T'})
  })

  it('omits an undefined description and id when not provided', () => {
    const item = toToneItem({label: 'T'}, 'line 1')

    expect(item).toEqual({description: undefined, id: undefined, label: 'T'})
  })

  it('throws when label is missing', () => {
    expect(() => toToneItem({description: 'desc'}, 'line 1')).toThrow(/must contain a "label" string property/)
  })
})
