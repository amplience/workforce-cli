import {describe, expect, it} from 'vitest'

import type {ImporterDefinition} from './importer.js'

import {extractReferences} from '../dependencies/extract-references.js'
import {createAiModelImporter} from './importers/ai-model.js'
import {noopTransport} from './importers/importer-test-utils.js'
import {Stage} from './orchestrate.js'
import {BLOCKED_DEPENDENCY, NOT_IN_DEPENDENCY_FILES, scanUnresolvedReferences} from './scan-unresolved.js'

type Item = {[key: string]: unknown; flowBody?: string; id: string; label: string;}

const toneId = (name: string): string => Buffer.from(`ContentGenerationTone:${name}`).toString('base64')
const brandId = (name: string): string => Buffer.from(`ContentGenerationBrandVoice:${name}`).toString('base64')
const modelId = Buffer.from('ContentGenerationModel:gpt').toString('base64')

function stage(kind: string, items: Item[], overrides: Partial<ImporterDefinition<Item, never>> = {}): Stage {
  const def = {kind, label: (item: Item) => item.label, sourceId: (item: Item) => item.id, ...overrides}
  return {def: def as unknown as Stage['def'], items}
}

const aiModelStage = (...items: Array<{enabled: boolean; id: string; lifecycle?: {stage: string}}>): Stage => ({
  def: createAiModelImporter(noopTransport(), 'hub-1', () => []) as unknown as Stage['def'],
  items,
})

describe('scanUnresolvedReferences', () => {
  it('flags a reference to an id absent from every stage', () => {
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('missing')}}

    const scan = scanUnresolvedReferences([stage('brand', [brand])])

    expect(scan.get(brand)).toEqual([
      {from: 'Brand', id: toneId('missing'), kind: 'tone', reason: NOT_IN_DEPENDENCY_FILES},
    ])
  })

  it('does not flag a reference to an id present in the stages', () => {
    const tone = {id: toneId('t'), label: 'Tone'}
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('t')}}

    const scan = scanUnresolvedReferences([stage('tone', [tone]), stage('brand', [brand])])

    expect(scan.size).toEqual(0)
  })

  it('ignores an item referencing itself', () => {
    const brand = {id: brandId('b'), label: 'Brand', self: {id: brandId('b')}}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).size).toEqual(0)
  })

  it('flags a reference to an ai-model absent from every stage, like any other id', () => {
    const brand = {id: brandId('b'), label: 'Brand', model: {id: modelId}}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).get(brand)).toEqual([
      {from: 'Brand', id: modelId, kind: 'ai-model', reason: NOT_IN_DEPENDENCY_FILES},
    ])
  })

  it('blocks dependants of a blocked item, however deep', () => {
    const tone = {brand: {id: brandId('missing')}, id: toneId('t'), label: 'Tone'}
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('t')}}
    const flow = {brand: {id: brandId('b')}, id: 'flow-1', label: 'Flow'}

    const scan = scanUnresolvedReferences([stage('tone', [tone]), stage('brand', [brand]), stage('flow', [flow])])

    expect(scan.get(tone)?.[0].reason).toEqual(NOT_IN_DEPENDENCY_FILES)
    expect(scan.get(brand)).toEqual([{from: 'Brand', id: toneId('t'), kind: 'tone', reason: BLOCKED_DEPENDENCY}])
    expect(scan.get(flow)).toEqual([{from: 'Flow', id: brandId('b'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
  })

  it('leaves unrelated items alone', () => {
    const blocked = {id: brandId('a'), label: 'A', tone: {id: toneId('missing')}}
    const fine = {id: brandId('b'), label: 'B'}

    const scan = scanUnresolvedReferences([stage('brand', [blocked, fine])])

    expect([...scan.keys()]).toEqual([blocked])
  })

  it('scans main entities against the stage ids, without adding their own', () => {
    const tone = {id: toneId('t'), label: 'Tone'}
    const ok = {label: 'Ok', references: [{id: toneId('t'), kind: 'tone' as const}]}
    const bad = {label: 'Bad', references: [{id: toneId('gone'), kind: 'tone' as const}]}
    const main = [ok, bad].map((entity) => ({item: entity, kind: 'flow', ...entity}))

    const scan = scanUnresolvedReferences([stage('tone', [tone])], main)

    expect([...scan.keys()]).toEqual([bad])
    expect(scan.get(bad)).toEqual([{from: 'Bad', id: toneId('gone'), kind: 'tone', reason: NOT_IN_DEPENDENCY_FILES}])
  })

  it('uses def.dependencyReferences for references inside a serialised field', () => {
    const flow = {flowBody: JSON.stringify({tone: toneId('gone')}), id: 'flow-1', label: 'Flow'}

    const scan = scanUnresolvedReferences([
      stage('flow', [flow], {dependencyReferences: (item) => extractReferences(item.flowBody as string)}),
    ])

    expect(scan.get(flow)?.[0]).toMatchObject({id: toneId('gone'), kind: 'tone'})
  })

  it('lists each referenced id once per item', () => {
    const brand = {a: toneId('gone'), b: toneId('gone'), id: brandId('b'), label: 'Brand'}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).get(brand)).toHaveLength(1)
  })

  describe('deprecated AI models', () => {
    it('blocks an item referencing a RETIRED model, and its dependants', () => {
      const model = {enabled: true, id: modelId, lifecycle: {stage: 'RETIRED'}}
      const template = {id: brandId('t'), label: 'Template', model: {id: modelId}}
      const flow = {brand: {id: brandId('t')}, id: 'flow-1', label: 'Flow'}

      const scan = scanUnresolvedReferences([aiModelStage(model), stage('brand', [template]), stage('flow', [flow])])

      expect(scan.has(model)).toEqual(false)
      expect(scan.get(template)).toEqual([
        {from: 'Template', id: modelId, kind: 'ai-model', reason: 'model has been deprecated'},
      ])
      expect(scan.get(flow)).toEqual([{from: 'Flow', id: brandId('t'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
    })

    it('does not block references to models that are not RETIRED', () => {
      const template = {id: brandId('t'), label: 'Template', model: {id: modelId}}

      const scan = scanUnresolvedReferences([
        aiModelStage({enabled: false, id: modelId, lifecycle: {stage: 'GA'}}),
        stage('brand', [template]),
      ])

      expect(scan.size).toEqual(0)
    })
  })
})
