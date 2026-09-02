import {describe, expect, it} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {createAudienceImporter, toAudienceItem} from './audience.js'
import {noopTransport} from './importer-test-utils.js'

describe('audience importer', () => {
  it('maps an import item into the create payload', () => {
    const def = createAudienceImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({ageRangeMax: 34, ageRangeMin: 18, gender: 'ALL', label: 'A'})

    expect(input).toMatchObject({
      ageRangeMax: 34,
      ageRangeMin: 18,
      cmsHubId: 'hub-1',
      gender: 'ALL',
      label: 'A',
    })
  })

  it('maps an import item into the update payload, using the existing id', () => {
    const def = createAudienceImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'aud-target', label: 'A'} as Audience
    const input = def.buildUpdate({ageRangeMax: 34, ageRangeMin: 18, gender: 'ALL', label: 'A'}, existing)

    expect(input).toMatchObject({ageRangeMax: 34, ageRangeMin: 18, gender: 'ALL', id: 'aud-target', label: 'A'})
  })

  it('matches existing audiences by label', () => {
    const def = createAudienceImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'aud-target', label: 'A'} as Audience

    expect(def.matchKey({ageRangeMax: 0, ageRangeMin: 0, gender: 'ALL', label: 'A'})).toEqual('A')
    expect(def.existingKey(existing)).toEqual('A')
  })

  it('parses a valid audience', () => {
    const item = toAudienceItem(
      {ageRangeMax: 34, ageRangeMin: 18, description: 'desc', gender: 'ALL', id: 'aud-1', label: 'A'},
      'line 1',
    )

    expect(item).toEqual({
      ageRangeMax: 34,
      ageRangeMin: 18,
      description: 'desc',
      gender: 'ALL',
      id: 'aud-1',
      label: 'A',
    })
  })

  it('defaults missing numeric age ranges to 0', () => {
    const item = toAudienceItem({gender: 'ALL', label: 'A'}, 'line 1')

    expect(item).toMatchObject({ageRangeMax: 0, ageRangeMin: 0})
  })

  it('throws when label is missing', () => {
    expect(() => toAudienceItem({gender: 'ALL'}, 'line 1')).toThrow(/must contain "label" and "gender"/)
  })

  it('throws when gender is missing', () => {
    expect(() => toAudienceItem({label: 'A'}, 'line 1')).toThrow(/must contain "label" and "gender"/)
  })
})
