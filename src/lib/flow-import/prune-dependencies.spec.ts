import {describe, expect, it} from 'vitest'

import type {EntityRef} from '../flow-export/entity-kinds.js'
import type {Stage} from '../import/orchestrate.js'

import {pruneDependencyStages} from './prune-dependencies.js'

// Real base64 GraphQL global ids so collectReferences classifies them by kind.
const toneA = Buffer.from('ContentGenerationTone:a').toString('base64')
const toneB = Buffer.from('ContentGenerationTone:b').toString('base64')
const brandA = Buffer.from('ContentGenerationBrandVoice:a').toString('base64')
const modelA = Buffer.from('ContentGenerationModel:a').toString('base64')
const templateA = Buffer.from('ContentGenerationBriefTemplate:a').toString('base64')

/** A minimal stage whose importer only needs a `kind` for the assertions. */
function stage(kind: string, items: Array<Record<string, unknown>>): Stage {
  return {def: {kind} as unknown as Stage['def'], items}
}

function ids(items: unknown[]): unknown[] {
  return items.map((item) => (item as {id: string}).id)
}

describe('prune-dependencies', () => {
  it('keeps only entities referenced by the seed and drops the rest', () => {
    const stages = [
      stage('tone', [
        {id: toneA, label: 'A'},
        {id: toneB, label: 'B'},
      ]),
    ]

    const seeds: EntityRef[] = [{id: toneA, kind: 'tone'}]
    const pruned = pruneDependencyStages(stages, seeds)

    expect(pruned).toHaveLength(1)
    expect(ids(pruned[0].items)).toEqual([toneA])
  })

  it('removes a stage that has no referenced items', () => {
    const stages = [stage('tone', [{id: toneA}]), stage('brand', [{id: brandA}])]

    const pruned = pruneDependencyStages(stages, [{id: toneA, kind: 'tone'}])

    expect(pruned).toHaveLength(1)
    expect(pruned[0].def.kind).toBe('tone')
  })

  it('follows transitive references discovered inside kept entities', () => {
    // A referenced brand carries a default tone; a referenced template carries a
    // model. Neither the tone nor the model is referenced by the flow directly.
    const stages = [
      stage('ai-model', [{enabled: true, id: modelA}]),
      stage('tone', [{id: toneA}, {id: toneB}]),
      stage('brand', [{id: brandA, tone: {id: toneA}}]),
      stage('custom-template', [{defaultModel: {id: modelA}, id: templateA}]),
    ]

    const seeds: EntityRef[] = [
      {id: brandA, kind: 'brand'},
      {id: templateA, kind: 'custom-template'},
    ]
    const pruned = pruneDependencyStages(stages, seeds)

    const byKind = Object.fromEntries(pruned.map((s) => [s.def.kind, ids(s.items)]))
    expect(byKind).toEqual({
      'ai-model': [modelA],
      brand: [brandA],
      'custom-template': [templateA],
      tone: [toneA],
    })
  })

  it('ignores a seed reference that is absent from the dependency files', () => {
    const stages = [stage('tone', [{id: toneA}])]

    const pruned = pruneDependencyStages(stages, [{id: toneB, kind: 'tone'}])

    expect(pruned).toEqual([])
  })
})
