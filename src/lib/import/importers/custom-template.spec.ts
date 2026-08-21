import {describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {emptyCounts} from '../counts.js'
import {buildExistingIndex, importItem} from '../engine.js'
import {createCustomTemplateImporter} from './custom-template.js'
import {ctx, noopTransport} from './importer-test-utils.js'

describe('custom-template importer', () => {
  it('skips a public (global) template as external but keeps its id', async () => {
    const create = vi.fn()
    const update = vi.fn()
    const def = createCustomTemplateImporter({...noopTransport(), create, update}, 'hub-1', () => [])
    const index = buildExistingIndex<CustomTemplate>([], (t) => t.label)

    const outcome = await importItem(def, {cmsHub: null, id: 't-global', label: 'T'}, ctx(index), emptyCounts())

    expect(outcome.action).toEqual('skipped')
    expect(outcome.reason).toContain('externally')
    expect(outcome.targetId).toEqual('t-global')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})