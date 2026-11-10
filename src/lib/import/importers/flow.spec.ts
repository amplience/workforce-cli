import {describe, expect, it} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import {buildExistingIndex} from '../engine.js'
import {createFlowImporter, INVALID_FLOW_JSON_REASON, toFlow} from './flow.js'
import {noopTransport} from './importer-test-utils.js'

describe('flow importer', () => {
  it('maps an import item into the create payload', () => {
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])
    const input = def.buildCreate({description: 'desc', flow: '{}', label: 'F', status: 'ENABLED'})

    expect(input).toMatchObject({cmsHubId: 'hub-1', description: 'desc', flow: '{}', label: 'F', status: 'ENABLED'})
  })

  it('maps an import item into the update payload, using the existing id', () => {
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'flow-target', label: 'F'} as Flow
    const input = def.buildUpdate({description: 'desc', flow: '{}', label: 'F', status: 'DISABLED'}, existing)

    expect(input).toMatchObject({description: 'desc', flow: '{}', id: 'flow-target', label: 'F', status: 'DISABLED'})
  })

  it('matches existing flows by label', () => {
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])
    const existing = {id: 'flow-target', label: 'F'} as Flow

    expect(def.matchKey({description: 'desc', flow: '{}', label: 'F'})).toEqual('F')
    expect(def.existingKey(existing)).toEqual('F')
  })

  it('finds dependency references inside the serialised flow body', () => {
    const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])
    const refs = def.dependencyReferences?.({description: 'desc', flow: JSON.stringify({toneId}), label: 'F'})

    expect(refs).toEqual([{id: toneId, kind: 'tone'}])
  })

  describe('decide', () => {
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])
    const index = buildExistingIndex<Flow>([], (flow) => flow.label)
    const existing = {id: 'flow-target', label: 'F'} as Flow
    const invalid = {description: 'desc', flow: '{not json', label: 'F'}
    const valid = {description: 'desc', flow: '{}', label: 'F'}

    it('skips a flow whose definition is not valid JSON', () => {
      expect(def.decide?.(invalid, existing, index, false)).toEqual({kind: 'skip', reason: INVALID_FLOW_JSON_REASON})
      expect(def.decide?.(invalid, undefined, index, false)).toEqual({kind: 'skip', reason: INVALID_FLOW_JSON_REASON})
    })

    it('creates or updates a flow whose definition is valid JSON', () => {
      expect(def.decide?.(valid, undefined, index, false)).toEqual({kind: 'create'})
      expect(def.decide?.(valid, existing, index, false)).toEqual({existing, kind: 'update'})
    })

    it('still matches an invalid flow when only resolving ids', () => {
      expect(def.decide?.(invalid, existing, index, true)).toEqual({existing, kind: 'update'})
    })
  })

  it('reports no dependency references for a flow whose definition is not valid JSON', () => {
    const def = createFlowImporter(noopTransport(), 'hub-1', () => [])

    expect(def.dependencyReferences?.({description: 'desc', flow: '{not json', label: 'F'})).toEqual([])
  })

  it('parses a valid flow, including a source id and status', () => {
    const item = toFlow({description: 'desc', flow: '{}', id: 'flow-1', label: 'F', status: 'ENABLED'}, 'line 1')

    expect(item).toEqual({description: 'desc', flow: '{}', id: 'flow-1', label: 'F', status: 'ENABLED'})
  })

  it('omits id and status when not present', () => {
    const item = toFlow({description: 'desc', flow: '{}', label: 'F'}, 'line 1')

    expect(item).toEqual({description: 'desc', flow: '{}', label: 'F'})
  })

  it('ignores an invalid status value', () => {
    const item = toFlow({description: 'desc', flow: '{}', label: 'F', status: 'BOGUS'}, 'line 1')

    expect(item.status).toBeUndefined()
  })

  it('throws when label, description or flow are missing', () => {
    expect(() => toFlow({description: 'desc', flow: '{}'}, 'line 1')).toThrow(
      /must contain "label", "description" and "flow"/,
    )
    expect(() => toFlow({flow: '{}', label: 'F'}, 'line 1')).toThrow(/must contain "label", "description" and "flow"/)
    expect(() => toFlow({description: 'desc', label: 'F'}, 'line 1')).toThrow(
      /must contain "label", "description" and "flow"/,
    )
  })
})
