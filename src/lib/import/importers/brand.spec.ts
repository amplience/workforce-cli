import {describe, expect, it} from 'vitest'

import {createBrandImporter} from './brand.js'
import {noopTransport} from './importer-test-utils.js'

describe('brand importer', () => {
  it('maps the (remapped) tone id into the create payload', () => {
    const def = createBrandImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({label: 'B', locale: 'en_US', tone: {id: 'tone-target'}})

    expect(input).toMatchObject({cmsHubId: 'hub-1', label: 'B', locale: 'en_US', tone: 'tone-target'})
  })
})
